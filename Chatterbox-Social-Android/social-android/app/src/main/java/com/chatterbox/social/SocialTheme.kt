package com.chatterbox.social

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.graphics.Color

@Composable
internal fun SocialTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = lightColorScheme(
            primary = Color(0xFF3443C8),
            onPrimary = Color.White,
            primaryContainer = Color(0xFFE2E5FF),
            onPrimaryContainer = Color(0xFF202984),
            secondaryContainer = Color(0xFFE9E3FA),
            background = Color(0xFFF3F4FB),
            surface = Color.White,
            onSurface = Color(0xFF181B32),
            surfaceVariant = Color(0xFFF0F1FB),
            outlineVariant = Color(0xFFDDE0EF),
        ),
        content = content,
    )
}
