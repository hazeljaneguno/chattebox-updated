package com.chatterbox.social

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp

private enum class Section(val title: String, val icon: ImageVector) {
    Feed("Feed", Icons.Filled.Home),
    Search("Discover", Icons.Filled.Search),
    Activity("Activity", Icons.Filled.Notifications),
    Account("Account", Icons.Filled.Person),
}

@Composable
internal fun SocialHome(model: SocialViewModel) {
    val context = LocalContext.current
    var section by rememberSaveable { mutableStateOf(Section.Feed) }
    var selected by remember { mutableStateOf<Person?>(null) }
    var settings by rememberSaveable { mutableStateOf(false) }
    var pendingHandoff by remember { mutableStateOf<Person?>(null) }
    var handoffError by remember { mutableStateOf<String?>(null) }

    fun message(person: Person?) {
        if (!openMessages(context, model.messengerUrl, person)) {
            pendingHandoff = person
            settings = true
            handoffError = "Set your deployed Chatterbox web address, or install the companion app with link support."
        }
    }

    BackHandler(selected != null || section != Section.Feed) {
        if (selected != null) selected = null else section = Section.Feed
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            Surface(shadowElevation = 1.dp) {
                Row(Modifier.statusBarsPadding().fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        if (selected == null && section == Section.Feed) {
                            SocialBrand()
                        } else {
                            Text(
                                text = if (selected != null) "Profile" else section.title,
                                style = MaterialTheme.typography.titleLarge,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }
                    if (selected != null) TextButton(onClick = { selected = null }) { Text("Back") }
                    FilledTonalIconButton(onClick = { message(null) }) {
                        Icon(Icons.Filled.Email, contentDescription = "Open Chatterbox messages")
                    }

                }
            }
        },
        bottomBar = {
            NavigationBar(containerColor = MaterialTheme.colorScheme.surface) {
                Section.entries.forEach { tab ->
                    NavigationBarItem(selected = section == tab && selected == null, onClick = {
                        selected = null
                        section = tab
                        if (tab == Section.Activity) model.refresh()
                    },
                        icon = {
                            val count = model.connections?.incoming.orEmpty().size + model.home?.invitations.orEmpty().size
                            if (tab == Section.Activity && count > 0) {
                                BadgedBox(badge = { Badge { Text(if (count > 99) "99+" else count.toString()) } }) {
                                    Icon(tab.icon, contentDescription = "$count pending requests and invitations")
                                }
                            } else {
                                Icon(tab.icon, contentDescription = null)
                            }
                        },
                        label = { Text(tab.title) },
                    )
                }
            }
        }
    ) { insets ->
        Box(Modifier.fillMaxSize().padding(insets).imePadding(), contentAlignment = Alignment.TopCenter) {
            val current = selected?.let { original ->
                (listOfNotNull(model.home?.me) + model.home?.people.orEmpty() + model.searchResults?.people.orEmpty() + model.home?.followers.orEmpty())
                    .firstOrNull { it.id == original.id } ?: original
            }
            key(section, selected?.id) {
                Column(Modifier.widthIn(max = 660.dp).fillMaxWidth().fillMaxHeight()
                    .verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    if (model.refreshing || model.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                    model.error?.let {
                        Text(it, color = MaterialTheme.colorScheme.error)
                        TextButton(onClick = {
                            model.refresh()
                            if (model.query.isNotBlank()) model.search(model.query)
                        }) { Text("Retry") }
                    }
                    model.notice?.let { Text(it, color = MaterialTheme.colorScheme.primary) }
                    when {
                        current != null -> ProfileScreen(model, current, onMessage = { message(current) })
                        section == Section.Feed -> Feed(model, onPerson = { selected = it }, onDiscover = { section = Section.Search })
                        section == Section.Search -> SearchScreen(model, onPerson = { selected = it })
                        section == Section.Activity -> ActivityScreen(model, onPerson = { selected = it })
                        else -> Account(model, onConfigure = { pendingHandoff = null; handoffError = null; settings = true })
                    }
                }
            }
        }
    }

    if (settings) {
        var address by remember { mutableStateOf(model.messengerUrl) }
        AlertDialog(onDismissRequest = { settings = false }, title = { Text("Chatterbox link") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    handoffError?.let { Text(it) }
                    OutlinedTextField(address, { address = it }, label = { Text("Chatterbox web URL") }, singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri))
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    model.saveMessenger(address)
                    if (handoffError == null || openMessages(context, address, pendingHandoff)) {
                        settings = false
                    } else {
                        handoffError = "Enter the HTTPS address of your Chatterbox frontend."
                    }
                }) { Text("Save") }
            }, dismissButton = { TextButton(onClick = { settings = false }) { Text("Cancel") } })
    }
}

@Composable
private fun SocialBrand() {
    val scale = remember { Animatable(0.88f) }

    LaunchedEffect(Unit) {
        scale.animateTo(1.08f, animationSpec = tween(220))
        scale.animateTo(1f, animationSpec = tween(160))
    }

    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(
            modifier = Modifier
                .size(36.dp)
                .graphicsLayer {
                    scaleX = scale.value
                    scaleY = scale.value
                }
                .clip(RoundedCornerShape(11.dp))
                .background(
                    Brush.linearGradient(
                        listOf(Color(0xFF287DFF), Color(0xFF1448BD))
                    )
                ),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = "FB",
                color = Color.White,
                style = MaterialTheme.typography.labelLarge,
                fontWeight = FontWeight.ExtraBold,
            )
        }

        Text(
            text = "Chatterbox Social",
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.Bold,
        )
    }
}

private fun openMessages(context: Context, address: String, person: Person?): Boolean {
    val target = person?.id ?: "inbox"
    fun Uri.Builder.withTarget() = appendQueryParameter("socialChat", target).apply {
        person?.let { appendQueryParameter("socialName", it.name) }
    }
    val nativeUri = Uri.Builder().scheme("chatterbox").authority("open").withTarget().build()
    val appIntent = Intent(Intent.ACTION_VIEW, nativeUri).addCategory(Intent.CATEGORY_BROWSABLE)
    try {
        if (appIntent.resolveActivity(context.packageManager) != null) {
            context.startActivity(appIntent)
            return true
        }
    } catch (_: ActivityNotFoundException) {
        // Fall through to the configured web app.
    }
    val base = Uri.parse(address.trim())
    if (base.scheme != "https" || base.host.isNullOrBlank() || base.userInfo != null) return false
    return try {
        context.startActivity(Intent(Intent.ACTION_VIEW, base.buildUpon().clearQuery().withTarget().build()))
        true
    } catch (_: ActivityNotFoundException) {
        false
    }
}
