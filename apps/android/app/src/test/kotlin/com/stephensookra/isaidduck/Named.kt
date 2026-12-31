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
        SpokenControl(node.id, node.words(), node.size.width / density, node.size.height / density)
    }
    val faults = mutableListOf<String>()
    for (control in spoken) {
        if (control.words.isBlank()) faults += "control ${control.id} has no spoken words"
        // Its own size. The touch area that Android reports is stretched to 48 dp, also where a neighbour is in the way.
        if (control.width < 47.9f || control.height < 47.9f) {
            faults += "control ${control.id} '${control.words}' is ${control.width} by ${control.height} dp, under 48 dp"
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

/** The name alone. What a person typed or chose is not a name, so a filled field still needs its label. */
private fun SemanticsNode.words() = buildList {
    addAll(config.getOrNull(SemanticsProperties.Text).orEmpty().map { it.text })
    addAll(config.getOrNull(SemanticsProperties.ContentDescription).orEmpty())
}.filter { it.isNotBlank() }.joinToString(" ")

private fun SemanticsNode.hasScrollableParent() =
    generateSequence(parent) { it.parent }.any { it.config.contains(SemanticsActions.ScrollBy) }
