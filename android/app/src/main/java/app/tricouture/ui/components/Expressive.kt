package app.tricouture.ui.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.material.icons.filled.Search
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/*
 * Briques du style « 2026 » (Material 3 Expressive) : grand bloc sombre pour
 * l'action du moment, tuiles et barre de navigation flottante. Les couleurs viennent du thème, Material You compris.
 */

/** Couleurs du grand bloc sombre (« Ce soir », mode cuisine). */
data class HeroColors(
    val container: Color,
    val content: Color,
    val muted: Color,
    val accent: Color,
    val onAccent: Color,
    /** Fond d'un élément posé sur le bloc (pastille, compteur). */
    val raised: Color,
    val outline: Color,
)

@Composable
fun heroColors(): HeroColors {
    val cs = MaterialTheme.colorScheme
    val dark = cs.background.luminance() < 0.5f
    return if (dark) HeroColors(
        container = cs.primaryContainer,
        content = cs.onPrimaryContainer,
        muted = cs.onPrimaryContainer.copy(alpha = 0.8f),
        accent = cs.primary,
        onAccent = cs.onPrimary,
        raised = cs.onPrimaryContainer.copy(alpha = 0.12f),
        outline = cs.onPrimaryContainer.copy(alpha = 0.4f),
    ) else {
        // Ton très foncé de la couleur principale (le thème n'en donne pas
        // toujours un : la couleur choisie peut s’arrêter à un ton moyen).
        val deep = lerp(cs.onPrimaryContainer, Color.Black, if (cs.onPrimaryContainer.luminance() > 0.05f) 0.6f else 0.2f)
        HeroColors(
            container = deep,
            content = cs.surface,
            muted = cs.surface.copy(alpha = 0.8f),
            accent = cs.inversePrimary,
            onAccent = deep,
            raised = cs.surface.copy(alpha = 0.12f),
            outline = cs.surface.copy(alpha = 0.4f),
        )
    }
}

/** Tuile colorée cliquable du tableau de bord. */
@Composable
fun BentoTile(
    container: Color,
    content: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    shape: Shape = RoundedCornerShape(28.dp),
    body: @Composable ColumnScope.() -> Unit,
) {
    Surface(onClick = onClick, shape = shape, color = container, contentColor = content, modifier = modifier) {
        Column(
            Modifier.fillMaxSize().padding(horizontal = 18.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.SpaceBetween,
            content = body,
        )
    }
}

data class NavItem(val route: String, val label: String, val icon: ImageVector)

/**
 * Barre de navigation flottante : une pilule sombre, l'onglet ouvert s'élargit
 * avec son nom.
 */
@Composable
fun FloatingNavBar(items: List<NavItem>, selected: String?, onSelect: (String) -> Unit, modifier: Modifier = Modifier) {
    val cs = MaterialTheme.colorScheme
    BoxWithConstraints(
        modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 16.dp, vertical = 10.dp),
        contentAlignment = Alignment.Center,
    ) {
        // Sur un écran étroit, le dernier bouton serait écrasé.
        val marge = if (maxWidth < 350.dp) 10.dp else 14.dp
        Surface(shape = CircleShape, color = cs.inverseSurface, shadowElevation = 6.dp) {
            Row(
                Modifier.padding(6.dp).selectableGroup(),
                horizontalArrangement = Arrangement.spacedBy(2.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                items.forEach { item ->
                    val on = item.route == selected
                    val bg by animateColorAsState(if (on) cs.inversePrimary else Color.Transparent, label = "nav")
                    val fg = if (on) cs.onPrimaryContainer else cs.inverseOnSurface
                    Row(
                        Modifier
                            .height(52.dp)
                            .clip(CircleShape)
                            .background(bg)
                            .selectable(selected = on, onClick = { onSelect(item.route) }, role = Role.Tab)
                            .animateContentSize()
                            .padding(horizontal = if (on) marge + 2.dp else marge),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(item.icon, contentDescription = if (on) null else item.label, tint = fg)
                        if (on) Text(item.label, color = fg, style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.ExtraBold, maxLines = 1)
                    }
                }
            }
        }
    }
}

/** Filtre en pilule, plus grand que le FilterChip par défaut ; `dot` : pastille de couleur devant. */
@Composable
fun RoundChip(label: String, selected: Boolean, onClick: () -> Unit, dot: Color? = null) {
    val cs = MaterialTheme.colorScheme
    val hero = heroColors()
    Surface(
        onClick = onClick,
        shape = CircleShape,
        color = if (selected) hero.container else cs.surface,
        contentColor = if (selected) hero.content else cs.onSurface,
        border = if (selected) null else androidx.compose.foundation.BorderStroke(1.5.dp, cs.outlineVariant),
        modifier = Modifier.height(44.dp),
    ) {
        Row(
            Modifier.padding(start = if (dot != null) 10.dp else 18.dp, end = 18.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (dot != null) Box(Modifier.size(22.dp).clip(CircleShape).background(dot))
            Text(label, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, maxLines = 1)
        }
    }
}

/** Champ de recherche en pilule pleine. */
@Composable
fun PillSearchField(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
    trailing: @Composable (() -> Unit)? = null,
    keyboardOptions: androidx.compose.foundation.text.KeyboardOptions = androidx.compose.foundation.text.KeyboardOptions.Default,
    keyboardActions: androidx.compose.foundation.text.KeyboardActions = androidx.compose.foundation.text.KeyboardActions.Default,
) {
    val cs = MaterialTheme.colorScheme
    TextField(
        value, onValueChange,
        placeholder = { Text(placeholder, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis) },
        leadingIcon = { Icon(androidx.compose.material.icons.Icons.Default.Search, null) },
        trailingIcon = trailing,
        singleLine = true,
        shape = CircleShape,
        keyboardOptions = keyboardOptions,
        keyboardActions = keyboardActions,
        colors = TextFieldDefaults.colors(
            focusedIndicatorColor = Color.Transparent,
            unfocusedIndicatorColor = Color.Transparent,
            unfocusedContainerColor = cs.surfaceContainerHigh,
            focusedContainerColor = cs.surfaceContainerHigh,
        ),
        modifier = modifier,
    )
}
