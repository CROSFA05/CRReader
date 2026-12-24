package com.crreader.app

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Puente nativo de sincronización para Android basado en Storage Access Framework.
 * Expone las mismas operaciones que `NativeSyncBridge` en la web:
 * pickSyncFile, readSyncFile, writeSyncFile, unlinkSyncFile,
 * describeSyncFile y backupSyncFile.
 *
 * Copia este archivo en:
 *   android/app/src/main/java/com/crreader/app/SyncFilePlugin.kt
 * y registra el plugin en MainActivity antes de `super.onCreate(savedInstanceState)`:
 *   registerPlugin(SyncFilePlugin::class.java)
 */
@CapacitorPlugin(name = "SyncFile")
class SyncFilePlugin : Plugin() {
    private val prefs by lazy {
        context.getSharedPreferences("crreader_sync", Activity.MODE_PRIVATE)
    }

    private fun getUri(): Uri? = prefs.getString("uri", null)?.let(Uri::parse)

    @PluginMethod
    fun pickSyncFile(call: PluginCall) {
        val create = call.getBoolean("create", false) ?: false
        val intent = if (create) {
            Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                type = "application/json"
                putExtra(Intent.EXTRA_TITLE, "crreader-sync.json")
            }
        } else {
            Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                type = "*/*"
                putExtra(
                    Intent.EXTRA_MIME_TYPES,
                    arrayOf("application/json", "text/plain", "application/octet-stream")
                )
            }
        }
        startActivityForResult(call, intent, "onPickSyncFile")
    }

    @ActivityCallback
    private fun onPickSyncFile(call: PluginCall, result: androidx.activity.result.ActivityResult) {
        if (result.resultCode != Activity.RESULT_OK) {
            call.resolve(JSObject())
            return
        }
        val uri = result.data?.data
        if (uri == null) {
            call.resolve(JSObject())
            return
        }
        try {
            context.contentResolver.takePersistableUriPermission(
                uri,
                Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            )
        } catch (_: SecurityException) {
            // Algunos proveedores no permiten permiso persistente; el archivo sigue usable
            // mientras dure la sesión.
        }
        prefs.edit().putString("uri", uri.toString()).apply()
        val response = JSObject()
        response.put("name", displayName(uri) ?: uri.lastPathSegment ?: "crreader-sync.json")
        call.resolve(response)
    }

    @PluginMethod
    fun readSyncFile(call: PluginCall) {
        val uri = getUri()
        if (uri == null) {
            call.resolve(JSObject())
            return
        }
        try {
            val content = context.contentResolver.openInputStream(uri)?.bufferedReader()?.use {
                it.readText()
            }
            if (content == null) {
                call.resolve(JSObject())
                return
            }
            call.resolve(JSObject().put("content", content))
        } catch (error: Exception) {
            call.reject("No se pudo leer el archivo de sincronización", error)
        }
    }

    @PluginMethod
    fun writeSyncFile(call: PluginCall) {
        val uri = getUri()
        if (uri == null) {
            call.reject("No hay un archivo de sincronización vinculado.")
            return
        }
        val content = call.getString("content") ?: ""
        try {
            context.contentResolver.openOutputStream(uri, "wt")?.use { stream ->
                stream.write(content.toByteArray(Charsets.UTF_8))
            } ?: throw IllegalStateException("No se pudo abrir el archivo para escritura")
            call.resolve()
        } catch (error: Exception) {
            call.reject("No se pudo escribir el archivo de sincronización", error)
        }
    }

    @PluginMethod
    fun unlinkSyncFile(call: PluginCall) {
        val uri = getUri()
        if (uri != null) {
            try {
                context.contentResolver.releasePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                )
            } catch (_: SecurityException) {
                // Ignorar permisos ya liberados.
            }
        }
        prefs.edit().remove("uri").apply()
        call.resolve()
    }

    @PluginMethod
    fun describeSyncFile(call: PluginCall) {
        val uri = getUri()
        if (uri == null) {
            call.resolve(JSObject())
            return
        }
        val response = JSObject()
        response.put("name", displayName(uri) ?: uri.lastPathSegment ?: "crreader-sync.json")
        call.resolve(response)
    }

    @PluginMethod
    fun backupSyncFile(call: PluginCall) {
        val content = call.getString("content")
        if (!content.isNullOrEmpty()) {
            prefs.edit().putString("backup", content).apply()
        }
        call.resolve()
    }

    private fun displayName(uri: Uri): String? {
        return try {
            context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                ?.use { cursor ->
                    if (cursor.moveToFirst()) cursor.getString(0) else null
                }
        } catch (_: Exception) {
            null
        }
    }
}
