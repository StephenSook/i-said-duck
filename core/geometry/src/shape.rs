//! Points, paths and the spot.
use protocol::Point;

pub fn gap(a: &Point, b: &Point) -> f64 {
    libm::hypot(b.x - a.x, b.y - a.y)
}
pub fn path_length(path: &[Point]) -> f64 {
    path.windows(2).fold(0.0, |sum, p| sum + gap(&p[0], &p[1]))
}

/// Each side of the spot, the last one back to the first point.
fn sides(polygon: &[Point]) -> impl Iterator<Item = (&Point, &Point)> {
    polygon.iter().zip(polygon.iter().cycle().skip(1))
}

fn edge_distance(p: &Point, polygon: &[Point]) -> f64 {
    sides(polygon).fold(f64::INFINITY, |best, (a, b)| {
        let (dx, dy) = (b.x - a.x, b.y - a.y);
        let square = dx * dx + dy * dy;
        let along = ((p.x - a.x) * dx + (p.y - a.y) * dy) / if square == 0.0 { 1.0 } else { square };
        let t = along.clamp(0.0, 1.0);
        best.min(libm::hypot(p.x - a.x - t * dx, p.y - a.y - t * dy))
    })
}

/// `grow` widens the spot in metres, or narrows it when negative. A point on the edge is inside.
pub fn in_spot(p: &Point, polygon: &[Point], grow: f64) -> bool {
    let crosses = |a: &Point, b: &Point| (a.y > p.y) != (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x;
    let inside = sides(polygon).filter(|(a, b)| crosses(a, b)).count() % 2 == 1;
    let edge = edge_distance(p, polygon);
    if edge < 1e-9 {
        return grow >= 0.0;
    }
    if inside { edge >= -grow } else { edge <= grow }
}

/// The point a share of the way along the path, 0 to 1.
pub fn point_along(path: &[Point], share: f64) -> Point {
    let mut left = share.clamp(0.0, 1.0) * path_length(path);
    for p in path.windows(2) {
        let (a, b) = (&p[0], &p[1]);
        let step = gap(a, b);
        if left <= step && step > 0.0 {
            return Point { x: a.x + ((b.x - a.x) * left) / step, y: a.y + ((b.y - a.y) * left) / step };
        }
        left -= step;
    }
    path.last().copied().unwrap_or(Point { x: 0.0, y: 0.0 })
}

/// Left, right, top and bottom of these points.
pub fn bounds(points: &[Point]) -> [f64; 4] {
    points.iter().fold([f64::INFINITY, f64::NEG_INFINITY, f64::INFINITY, f64::NEG_INFINITY], |[l, r, t, b], p| [l.min(p.x), r.max(p.x), t.min(p.y), b.max(p.y)])
}

/// Metres walked before first standing in the spot. The first contact can be a single vertex.
pub fn metres_to_spot(path: &[Point], spot: &[Point], grow: f64) -> Option<f64> {
    if in_spot(path.first()?, spot, grow) {
        return Some(0.0);
    }
    let room = grow.max(0.0) + 1e-6;
    let [left, right, top, bottom] = bounds(spot);
    let (left, right, top, bottom) = (left - room, right + room, top - room, bottom + room);
    let mut walked = 0.0;
    for p in path.windows(2) {
        let (a, b) = (&p[0], &p[1]);
        let step = gap(a, b);
        // Most of a path is nowhere near the spot. If this whole step is outside the box around it, no point on it can be inside.
        let outside = a.x.max(b.x) < left || a.x.min(b.x) > right || a.y.max(b.y) < top || a.y.min(b.y) > bottom;
        if !outside
            && step != 0.0
            && let Some(first) = first_contact(a, b, step, spot, grow)
        {
            return Some(walked + first * step);
        }
        walked += step;
    }
    None
}

/// The share of this one step walked before it touches the spot.
fn first_contact(a: &Point, b: &Point, step: f64, spot: &[Point], grow: f64) -> Option<f64> {
    let (dx, dy) = (b.x - a.x, b.y - a.y);
    let mut first = f64::INFINITY;
    // Offset boundaries consist of parallel lines and circular arcs around vertices.
    // Check candidates against the whole polygon to discard extensions and hidden arcs.
    let mut consider = |t: f64| {
        if !(-1e-12..=1.0 + 1e-12).contains(&t) || t >= first {
            return;
        }
        let t = t.clamp(0.0, 1.0);
        if in_spot(&Point { x: a.x + dx * t, y: a.y + dy * t }, spot, grow + if grow != 0.0 { 1e-9 } else { 0.0 }) {
            first = t;
        }
    };
    for (c, d) in sides(spot) {
        let (ex, ey) = (d.x - c.x, d.y - c.y);
        let (x, y) = (c.x - a.x, c.y - a.y);
        let det = dx * ey - dy * ex;
        let cross = x * ey - y * ex;
        let mid = (x * dx + y * dy) / (step * step);
        if grow == 0.0 {
            if det != 0.0 {
                consider(cross / det);
            }
            // Includes collinear overlap and a touch at either end of an edge.
            if (x * dy - y * dx).abs() <= 1e-9 * step {
                consider(mid);
            }
        } else {
            let offset = grow * libm::hypot(ex, ey);
            if det != 0.0 {
                consider((cross - offset) / det);
                consider((cross + offset) / det);
            }
            let off = (x * dy - y * dx) / step;
            let radius2 = grow * grow - off * off;
            if radius2 >= -1e-12 {
                let half = radius2.max(0.0).sqrt() / step;
                consider(mid - half);
                consider(mid + half);
            }
        }
    }
    consider(1.0);
    first.is_finite().then_some(first)
}
