package com.stephensookra.isaidduck

import androidx.activity.SystemBarStyle
import androidx.activity.compose.LocalActivity
import androidx.activity.ComponentActivity
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.coerceAtMost
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.stephensookra.isaidduck.room.Step
import kotlinx.coroutines.delay
import kotlin.time.Duration.Companion.milliseconds

/** The colours of the website. Yellow means you are a player, pale sky means you are the coach, night is the answer. */
object Paint {
    val ink = Color(0xFF0A1A33)
    val paper = Color(0xFFF4F1E6)
    val sun = Color(0xFFFFC93C)
    val paleSun = Color(0xFFFFF1BF)
    val deepSky = Color(0xFF0067B8)
    val paleSky = Color(0xFFD3F1FF)
    val deepCoral = Color(0xFFC2321A)
    val paleCoral = Color(0xFFFBE3DD)
    val night = Color(0xFF2B2A7C)
    /** A main button that is off, in the website's colours. */
    val off = Color(0xFFCFD3DC)
    val offText = Color(0xFF46506A)
    val wall = Color(0xFFD9D3BD)
    val quietText = Color(0xFF5F5C48)
}

private fun nunito(weight: Int) = Font(R.font.nunito, FontWeight(weight), variationSettings = FontVariation.Settings(FontVariation.weight(weight)))
val Nunito = FontFamily(nunito(600), nunito(800), nunito(900))

/** Every size here grows with the person's own text size. */
object Type {
    private fun nunito(size: Int, weight: Int) = TextStyle(fontFamily = Nunito, fontWeight = FontWeight(weight), fontSize = size.sp, lineHeight = 1.4.em, fontFeatureSettings = "tnum")
    val body = nunito(17, 600)
    val small = nunito(15, 600)
    val strong = nunito(17, 800)
    val button = nunito(18, 900)
    val tag = nunito(14, 900)
    val quote = nunito(22, 900).copy(lineHeight = 1.25.em)
    val title = TextStyle(fontFamily = FontFamily(Font(R.font.duck_title)), lineHeight = 1.16.em)
}

@Composable
fun Look(content: @Composable () -> Unit) {
    val colours = lightColorScheme(primary = Paint.ink, onPrimary = Color.White, surface = Color.White, surfaceContainerHigh = Color.White, onSurface = Paint.ink, background = Paint.sun, onBackground = Paint.ink)
    MaterialTheme(colours, typography = Typography(headlineSmall = Type.quote)) {
        CompositionLocalProvider(LocalContentColor provides Paint.ink, LocalTextStyle provides Type.body, content = content)
    }
}

/** Very large text needs one column and a button that does not cover half the page. */
@Composable
fun bigText() = LocalDensity.current.fontScale >= 1.5f

/** Two columns: on a phone lying down, on a tablet, never with very large text. */
@Composable
fun twoColumns(): Boolean {
    val window = LocalWindowInfo.current.containerSize
    return window.width > window.height && window.width >= with(LocalDensity.current) { 600.dp.toPx() } && !bigText()
}

/** In a column of its own a map takes the height that is left. In a page that scrolls it is as wide as the page. */
fun Modifier.mapIn(column: ColumnScope, ownColumn: Boolean) =
    with(column) { align(Alignment.CenterHorizontally).then(if (ownColumn) Modifier.weight(1f, fill = false) else Modifier) }

/** The next page has its button in the same place. Waiting a moment stops a double tap from pressing both. */
private val LocalAwake = staticCompositionLocalOf { { true } }
internal val LocalPageControls = compositionLocalOf<(@Composable () -> Unit)?> { null }

/**
 * A coloured page: the header, what is on it, and one main button that is always on screen.
 * `beside` is the left column when there is room for two. It fits the height of the screen, so a map is always whole.
 * With `five`, everybody stands behind the button, when that leaves enough room for the words.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun Page(
    name: String, tone: Color, onAbout: (() -> Unit)?, beside: (@Composable ColumnScope.() -> Unit)? = null,
    widest: Dp = if (beside == null) 760.dp else 1240.dp, five: Boolean = false, footer: @Composable () -> Unit, content: @Composable ColumnScope.() -> Unit,
) {
    val dark = tone == Paint.night
    val activity = LocalActivity.current as? ComponentActivity
    LaunchedEffect(dark, activity) {
        val clear = android.graphics.Color.TRANSPARENT
        val bars = if (dark) SystemBarStyle.dark(clear) else SystemBarStyle.light(clear, clear)
        activity?.enableEdgeToEdge(bars, bars)
    }
    var awake by remember { mutableStateOf(false) }
    val arrive = remember { Animatable(0f) }
    LaunchedEffect(Unit) { arrive.animateTo(1f, tween(180)) }
    LaunchedEffect(Unit) {
        delay(400.milliseconds)
        awake = true
    }

    CompositionLocalProvider(LocalAwake provides { awake }) {
        BoxWithConstraints(Modifier.fillMaxSize().background(tone).windowInsetsPadding(WindowInsets.safeDrawing).semantics { paneTitle = name }, Alignment.TopCenter) {
            // The keyboard leaves no room for the button on a phone lying down.
            val sticky = !bigText() && !(WindowInsets.isImeVisible && maxHeight < 320.dp)
            Row(
                Modifier.fillMaxSize().widthIn(max = widest)
                    .graphicsLayer {
                        alpha = arrive.value
                        translationY = (1 - arrive.value) * 12.dp.toPx()
                    },
            ) {
                if (beside != null) {
                    Column(Modifier.weight(0.58f).fillMaxHeight().padding(start = 16.dp, top = 12.dp, bottom = 12.dp), Arrangement.spacedBy(8.dp), content = beside)
                }
                Column(Modifier.weight(if (beside == null) 1f else 0.42f).fillMaxHeight()) {
                    // The space at the sides is inside the scrolling part, so a thumb at the edge scrolls too.
                    Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 16.dp), Arrangement.spacedBy(16.dp)) {
                        LocalPageControls.current?.invoke()
                        Header(dark, onAbout)
                        ScreenButton(dark)
                        content()
                        LocalPracticeAction.current?.let { action ->
                            QuietButton("Join a room", colour = if (dark) Color.White else Paint.ink) { action(PracticeAction.JoinRoom) }
                            QuietButton("Start over", colour = if (dark) Color.White else Paint.ink) { action(PracticeAction.StartOver) }
                        }
                        if (!sticky) footer()
                    }
                    if (sticky) Box(Modifier.fillMaxWidth(), Alignment.BottomCenter) {
                        val under = WindowInsets.safeDrawing.asPaddingValues().calculateBottomPadding()
                        val row = this@BoxWithConstraints.maxWidth.coerceAtMost(520.dp)
                        val words = 275.dp * LocalDensity.current.fontScale
                        // The row ends at the end of the screen, not above the system's own bar. With less room it stands lower, down to the shoulders.
                        val tall = (row / FIVE - under).coerceAtMost(this@BoxWithConstraints.maxHeight - words)
                        if (five && tall + under >= row / FIVE * 0.7f) {
                            Five(row, Modifier.padding(top = 8.dp).height(tall))
                        }
                        Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), Alignment.Center) { footer() }
                    }
                }
            }
        }
    }
}

internal val LocalMadeUp = staticCompositionLocalOf { true }

/** Actions available while a practice round is open. The first page, the card and every room have their own. */
internal enum class PracticeAction { JoinRoom, StartOver }
/** False while another page lies over the practice. A replay stops then, so a phone in the hand does not buzz for nothing. */
internal val LocalSeen = compositionLocalOf { true }
internal val LocalPracticeAction = staticCompositionLocalOf<((PracticeAction) -> Unit)?> { null }

@Composable
private fun Header(dark: Boolean, onAbout: (() -> Unit)?) {
    Row(Modifier.fillMaxWidth().padding(top = 4.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
        if (!bigText()) Image(painterResource(R.drawable.drawn_duck), contentDescription = null, Modifier.size(40.dp))
        Box(Modifier.weight(1f)) { if (LocalMadeUp.current) Tag("Made-up round") }
        if (onAbout != null) QuietButton("About", colour = if (dark) Color.White else Paint.ink, onClick = onAbout)
    }
}

/** Giant rounded capitals. The screen reader gets the plain words. `shown` is the same text, cut into lines. */
@Composable
fun Title(text: String, size: TextUnit = 40.sp, shown: String = text) {
    Text(
        shown.uppercase(), Modifier.clearAndSetSemantics {
            this.text = AnnotatedString(text)
            heading()
        },
        style = Type.title.copy(fontSize = size, lineBreak = LineBreak.Heading),
    )
}

@Composable
fun Tag(text: String) {
    Text(text, Modifier.background(Paint.paleSun, RoundedCornerShape(16.dp)).padding(horizontal = 12.dp, vertical = 4.dp), color = Paint.ink, style = Type.tag)
}

@Composable
fun Card(content: @Composable ColumnScope.() -> Unit) {
    CompositionLocalProvider(LocalContentColor provides Paint.ink) {
        Column(Modifier.fillMaxWidth().background(Color.White, RoundedCornerShape(24.dp)).padding(16.dp), Arrangement.spacedBy(12.dp), content = content)
    }
}

/** The one main button on a page. */
@Composable
fun MainButton(
    text: String, fill: Color = Paint.ink, colour: Color = Color.White, enabled: Boolean = true,
    detail: String? = null, onClick: () -> Unit,
) {
    val awake = LocalAwake.current
    val touch = remember { MutableInteractionSource() }
    val pressed by touch.collectIsPressedAsState()
    val size by animateFloatAsState(if (pressed) 0.97f else 1f, tween(120), label = "press")
    val shape = RoundedCornerShape(28.dp)
    CompositionLocalProvider(LocalContentColor provides if (enabled) colour else Paint.offText) {
        Box(
            Modifier.widthIn(max = 520.dp).fillMaxWidth().graphicsLayer {
                scaleX = size
                scaleY = size
            }.clip(shape).background(if (enabled) fill else Paint.off).clickable(touch, ripple(), enabled = enabled, role = Role.Button) { if (awake()) onClick() }
                .heightIn(min = 56.dp).padding(horizontal = 24.dp, vertical = 8.dp),
            Alignment.Center,
        ) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(text, textAlign = TextAlign.Center, style = Type.button)
                if (detail != null) Text(detail, textAlign = TextAlign.Center, style = Type.small)
            }
        }
    }
}

/** Small and plain, for things a person may do. */
@Composable
fun QuietButton(text: String, modifier: Modifier = Modifier, colour: Color = Paint.deepSky, spoken: String = text,
    enabled: Boolean = true, onClick: () -> Unit) {
    Box(
        modifier.clip(RoundedCornerShape(12.dp)).clickable(enabled = enabled, role = Role.Button, onClick = onClick).semantics { contentDescription = spoken }
            .defaultMinSize(48.dp, 48.dp),
        Alignment.Center,
    ) { Text(text, Modifier.clearAndSetSemantics {}, color = if (enabled) colour else Paint.offText, style = Type.button, textDecoration = TextDecoration.Underline) }
}

/** A button that stays on until it is pressed again. */
@Composable
fun Toggle(text: String, on: Boolean, enabled: Boolean = true, checkMark: Boolean = false, onChange: (Boolean) -> Unit) {
    val shape = RoundedCornerShape(28.dp)
    val size = if (checkMark) Modifier.semantics { stateDescription = if (on) "Selected" else "Not selected" }
        else Modifier.fillMaxWidth()
    Row(
        size.clip(shape).background(if (on) Paint.ink else Color.White).border(2.dp, Paint.ink, shape)
            .toggleable(on, enabled = enabled, role = Role.Button, onValueChange = onChange).heightIn(min = 48.dp).padding(horizontal = 16.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically,
    ) {
        if (checkMark) Text("\u2713", Modifier.padding(end = 8.dp).clearAndSetSemantics {},
            color = if (on) Color.White else Color.Transparent, style = Type.strong)
        Text(text, color = if (on) Color.White else Paint.ink, style = Type.strong)
    }
}

/** What went wrong and what to do. It keeps the person's work on screen. */
@Composable
fun Fault(why: String, fix: String, modifier: Modifier = Modifier) {
    Text(
        "$why $fix",
        modifier.fillMaxWidth().background(Paint.paleCoral, RoundedCornerShape(12.dp)).padding(12.dp).semantics { liveRegion = LiveRegionMode.Assertive },
        color = Paint.ink, style = Type.strong,
    )
}

/** Why a button did nothing. It moves into sight by itself. */
@Composable
fun Fault(refusal: Step.Refused?) {
    if (refusal == null) return
    val sight = remember { BringIntoViewRequester() }
    LaunchedEffect(refusal) { sight.bringIntoView() }
    Fault(refusal.why, refusal.fix, Modifier.bringIntoViewRequester(sight))
}

/** One line of words. Done closes the keyboard. */
@Composable
fun SentenceField(name: String, value: String, onChange: (String) -> Unit) =
    SentenceField(name, value, VisualTransformation.None, onChange)

@Composable
fun SentenceField(name: String, value: String, mask: VisualTransformation, onChange: (String) -> Unit) {
    val focus = LocalFocusManager.current
    val hidden = mask != VisualTransformation.None
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(name, Modifier.clearAndSetSemantics {}, style = Type.strong)
        BasicTextField(
            value, { onChange(it.lines().joinToString(" ")) },
            Modifier.fillMaxWidth().semantics {
                contentDescription = name
                if (hidden) {
                    val shown = mask.filter(AnnotatedString(value)).text
                    this[SemanticsProperties.InputText] = shown
                    this[SemanticsProperties.EditableText] = shown
                }
            },
            visualTransformation = mask,
            textStyle = Type.body.copy(color = Paint.ink),
            keyboardOptions = if (hidden) KeyboardOptions(keyboardType = KeyboardType.Uri, autoCorrectEnabled = false, imeAction = ImeAction.Done)
                else KeyboardOptions(KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
            keyboardActions = KeyboardActions { focus.clearFocus() },
            cursorBrush = SolidColor(Paint.ink),
            decorationBox = { field ->
                Box(Modifier.fillMaxWidth().background(Color.White, fieldShape).border(2.dp, Paint.ink, fieldShape).heightIn(min = 48.dp).padding(12.dp), Alignment.CenterStart) { field() }
            },
        )
    }
}

val fieldShape = RoundedCornerShape(12.dp)
