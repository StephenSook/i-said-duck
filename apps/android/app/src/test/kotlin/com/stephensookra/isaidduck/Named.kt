package com.stephensookra.isaidduck

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteractionsProvider
import androidx.compose.ui.test.performScrollTo

internal data class NamedResult(val controls: Int, val faults: List<String>)

// Add a name here only after reading both controls and confirming that they do the same thing.
private val allowedDoubles = mapOf<String, String>()

internal fun namedAudit(page: SemanticsNodeInteractionsProvider, density: Float): NamedResult {
    val nodes = page.onAllNodes(SemanticsMatcher("all merged nodes") { true }).fetchSemanticsNodes()
    val controls = nodes.filter { it.isControl() && !it.isHidden() }
    val spoken = controls.map { original ->
        val selector = SemanticsMatcher("node ${original.id}") { it.id == original.id }
        if (original.hasScrollableParent()) page.onNode(selector).performScrollTo()
        val node = page.onNode(selector).fetchSemanticsNode()
        SpokenControl(node.id, node.words(), node.touchBoundsInRoot.width / density, node.touchBoundsInRoot.height / density)
    }
    val faults = mutableListOf<String>()
    for (control in spoken) {
        if (control.words.isBlank()) faults += "control ${control.id} has no spoken words"
        if (control.width < 48f || control.height < 48f) {
            faults += "control ${control.id} '${control.words}' has a ${control.width} by ${control.height} dp touch area, under 48 dp"
        }
    }
    for ((words, copies) in spoken.filter { it.words.isNotBlank() }.groupBy { it.words }) {
        if (copies.size > 1 && words !in allowedDoubles) {
            faults += "controls ${copies.joinToString { it.id.toString() }} have the same words: $words"
        }
    }
    return NamedResult(controls.size, faults)
}

private data class SpokenControl(val id: Int, val words: String, val width: Float, val height: Float)

private fun SemanticsNode.isControl() =
    config.contains(SemanticsActions.OnClick) || config.contains(SemanticsActions.OnLongClick) ||
        config.contains(SemanticsActions.SetProgress) || config.contains(SemanticsActions.SetText) ||
        config.contains(SemanticsProperties.ToggleableState)

private fun SemanticsNode.isHidden() = config.contains(SemanticsProperties.HideFromAccessibility)

private fun SemanticsNode.words(): String {
    val name = buildList {
        addAll(config.getOrNull(SemanticsProperties.Text).orEmpty().map { it.text })
        config.getOrNull(SemanticsProperties.EditableText)?.text?.let(::add)
        addAll(config.getOrNull(SemanticsProperties.ContentDescription).orEmpty())
    }.filter { it.isNotBlank() }.joinToString(" ")
    if (name.isBlank()) return ""
    return listOfNotNull(name, config.getOrNull(SemanticsProperties.StateDescription)?.takeIf { it.isNotBlank() })
        .joinToString(" ")
}

private fun SemanticsNode.hasScrollableParent() =
    generateSequence(parent) { it.parent }.any { it.config.contains(SemanticsActions.ScrollBy) }