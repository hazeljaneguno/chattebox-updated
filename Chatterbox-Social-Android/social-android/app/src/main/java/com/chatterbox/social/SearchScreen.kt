package com.chatterbox.social

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

@Composable
internal fun SearchScreen(model: SocialViewModel, onPerson: (Person) -> Unit) {
    var tab by rememberSaveable { mutableStateOf("People") }
    OutlinedTextField(model.query, { model.search(it.take(80)) }, label = { Text("Search people or pages") },
        leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) }, singleLine = true, modifier = Modifier.fillMaxWidth())
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        listOf("People", "Creators", "Pages").forEach { label ->
            FilterChip(selected = tab == label, onClick = { tab = label }, label = { Text(label) })
        }
    }
    val result = if (model.query.isBlank()) model.home else model.searchResults
    if (result == null) {
        if (model.error == null) Text("Loading results…")
        return
    }
    if (tab == "Pages") {
        if (result.pages.isEmpty()) Text("No pages found.")
        result.pages.forEach { PageCard(model, it) }
        return
    }
    if (model.query.isBlank() && tab == "People") {
        val suggestions = model.connections?.suggestions.orEmpty()
        if (suggestions.isNotEmpty()) {
            Heading("People you may know")
            suggestions.forEach { person ->
                Panel {
                    PersonRow(person, model.origin, "${person.shared} shared group chat(s)") { onPerson(person) }
                    OutlinedButton(enabled = !model.busy, onClick = { model.friendship(person, "request") }) { Text("Add friend") }
                }
            }
        }
        Heading("Chatterbox accounts")
    }
    val people = result.people.filter { tab != "Creators" || it.creator }
    if (people.isEmpty()) Text("No matching accounts.")
    people.forEach { person -> Panel { PersonRow(person, model.origin) { onPerson(person) } } }
}
