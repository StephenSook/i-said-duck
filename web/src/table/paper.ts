import type { Matrix4 } from 'three'

// One unlit program and one reusable buffer for the paper, paths and time sheet.
export function paper(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { antialias: true })
  if (!gl) throw new Error('WebGL unavailable')
  const program = gl.createProgram()
  const buffer = gl.createBuffer()
  const dispose = () => {
    gl.deleteBuffer(buffer)
    gl.deleteProgram(program)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
  function attach(type: number, source: string) {
    const shader = gl!.createShader(type)!
    gl!.shaderSource(shader, source)
    gl!.compileShader(shader)
    gl!.attachShader(program, shader)
    gl!.deleteShader(shader)
  }
  try {
    attach(gl.VERTEX_SHADER, `#version 300 es
      layout(location=0) in vec3 point;
      uniform mat4 camera;
      void main() { gl_Position = camera * vec4(point, 1.0); }`)
    attach(gl.FRAGMENT_SHADER, `#version 300 es
      precision mediump float;
      uniform vec4 tint;
      out vec4 pixel;
      void main() { pixel = tint; }`)
    gl.linkProgram(program)
    if (!buffer || !gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Cannot draw the table')
  } catch (error) {
    dispose()
    throw error
  }
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0)
  gl.enable(gl.DEPTH_TEST)
  gl.enable(gl.BLEND)
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  const camera = gl.getUniformLocation(program, 'camera')
  const tint = gl.getUniformLocation(program, 'tint')
  return {
    dispose,
    begin(matrix: Matrix4) {
      const ratio = Math.min(devicePixelRatio, 2)
      const width = Math.floor(canvas.clientWidth * ratio)
      const height = Math.floor(canvas.clientHeight * ratio)
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      }
      gl.viewport(0, 0, width, height)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.uniformMatrix4fv(camera, false, matrix.elements)
    },
    paint(points: number[], color: string, opacity = 1) {
      const rgb = parseInt(color.slice(1), 16)
      gl.uniform4f(tint, (rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255, opacity)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STREAM_DRAW)
      gl.drawArrays(gl.TRIANGLES, 0, points.length / 3)
    },
  }
}
