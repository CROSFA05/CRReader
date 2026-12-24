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
import java.io.FileNotFoundException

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

    private fun clearSyncUri() {
        prefs.edit().remove("uri").apply()
    }

    private fun clearFolderUri() {
        prefs.edit().remove("folderUri").apply()
    }

    /**
     * true = el documento existe, false = ya no existe / sin permiso (URI SAF caducado,
     * archivo movido o borrado en el proveedor, p. ej. Drive), null = no se pudo comprobar.
     */
    private fun documentExists(uri: Uri): Boolean? {
        return try {
            context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                ?.use { it.moveToFirst() } ?: false
        } catch (_: FileNotFoundException) {
            false
        } catch (_: SecurityException) {
            false
        } catch (_: Exception) {
            null
        }
    }

    private fun takePersistablePermissions(uri: Uri, resultData: Intent?, read: Boolean, write: Boolean) {
        val granted = (resultData?.flags ?: 0)
        val canRead = read && (granted and Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0
        val canWrite = write && (granted and Intent.FLAG_GRANT_WRITE_URI_PERMISSION) != 0
        val mask = (if (canRead) Intent.FLAG_GRANT_READ_URI_PERMISSION else 0) or
            (if (canWrite) Intent.FLAG_GRANT_WRITE_URI_PERMISSION else 0)
        if (mask != 0) {
            try {
                context.contentResolver.takePersistableUriPermission(uri, mask)
                return
            } catch (_: Exception) {
                // Intentar por permiso individual abajo.
            }
        }
        if (read) {
            try {
                context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
            } catch (_: Exception) {
            }
        }
        if (write) {
            try {
                context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            } catch (_: Exception) {
            }
        }
    }

    @PluginMethod
    fun pickSyncFile(call: PluginCall) {
        val create = call.getBoolean("create", false) ?: false
        val intent = if (create) {
            Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                addFlags(
                    Intent.FLAG_GRANT_READ_URI_PERMISSION or
                        Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
                        Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                )
                type = "application/json"
                putExtra(Intent.EXTRA_TITLE, "crreader-sync.json")
            }
        } else {
            Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                addFlags(
                    Intent.FLAG_GRANT_READ_URI_PERMISSION or
                        Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
                        Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                )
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
        takePersistablePermissions(uri, result.data, read = true, write = true)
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
        } catch (error: FileNotFoundException) {
            // URI SAF caducado, o el archivo se movió/borró en el proveedor (Drive, etc.).
            clearSyncUri()
            call.reject("El archivo de sincronización vinculado ya no existe o se movió. Vuelve a vincularlo en Configuración > Sincronización.", error)
        } catch (error: SecurityException) {
            clearSyncUri()
            call.reject("No hay permiso para leer el archivo de sincronización. Vuelve a vincularlo.", error)
        } catch (error: Exception) {
            call.reject("No se pudo leer el archivo de sincronización: ${error.message ?: "error desconocido"}", error)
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
        } catch (error: FileNotFoundException) {
            clearSyncUri()
            call.reject("El archivo de sincronización vinculado ya no existe o se movió. Vuelve a vincularlo en Configuración > Sincronización.", error)
        } catch (error: SecurityException) {
            clearSyncUri()
            call.reject("No hay permiso para escribir el archivo de sincronización. Vuelve a vincularlo.", error)
        } catch (error: Exception) {
            call.reject("No se pudo escribir el archivo de sincronización: ${error.message ?: "error desconocido"}", error)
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
        if (documentExists(uri) == false) {
            // No seguir anunciando como vinculado un URI que ya no existe:
            // eso hacía que la app reintentara la sincronización en bucle.
            clearSyncUri()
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

    private fun getFolderUri(): Uri? = prefs.getString("folderUri", null)?.let(Uri::parse)

    @PluginMethod
    fun pickEpubFolder(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
            addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION or
                    Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or
                    Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
            )
        }
        startActivityForResult(call, intent, "onPickEpubFolder")
    }

    @ActivityCallback
    private fun onPickEpubFolder(call: PluginCall, result: androidx.activity.result.ActivityResult) {
        if (result.resultCode != Activity.RESULT_OK) {
            call.resolve(JSObject())
            return
        }
        val uri = result.data?.data
        if (uri == null) {
            call.resolve(JSObject())
            return
        }
        takePersistablePermissions(uri, result.data, read = true, write = false)
        prefs.edit().putString("folderUri", uri.toString()).apply()
        val response = JSObject()
        response.put("name", displayName(uri) ?: uri.lastPathSegment ?: "EPUBs")
        call.resolve(response)
    }

    @PluginMethod
    fun describeEpubFolder(call: PluginCall) {
        val uri = getFolderUri()
        if (uri == null) {
            call.resolve(JSObject())
            return
        }
        if (documentExists(uri) == false) {
            clearFolderUri()
            call.resolve(JSObject())
            return
        }
        val response = JSObject()
        response.put("name", displayName(uri) ?: uri.lastPathSegment ?: "EPUBs")
        call.resolve(response)
    }

    @PluginMethod
    fun unlinkEpubFolder(call: PluginCall) {
        val uri = getFolderUri()
        if (uri != null) {
            try {
                context.contentResolver.releasePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION
                )
            } catch (_: SecurityException) {
                // Ignorar.
            }
        }
        prefs.edit().remove("folderUri").apply()
        call.resolve()
    }

    @PluginMethod
    fun listEpubFolder(call: PluginCall) {
        val treeUri = getFolderUri()
        if (treeUri == null) {
            call.resolve(JSObject().put("files", com.getcapacitor.JSArray()))
            return
        }
        val files = com.getcapacitor.JSArray()
        try {
            val childrenUri = android.provider.DocumentsContract.buildChildDocumentsUriUsingTree(
                treeUri,
                android.provider.DocumentsContract.getTreeDocumentId(treeUri)
            )
            context.contentResolver.query(
                childrenUri,
                arrayOf(
                    android.provider.DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    android.provider.DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                    android.provider.DocumentsContract.Document.COLUMN_MIME_TYPE,
                    android.provider.DocumentsContract.Document.COLUMN_SIZE,
                    android.provider.DocumentsContract.Document.COLUMN_LAST_MODIFIED
                ),
                null,
                null,
                null
            )?.use { cursor ->
                val idIdx = cursor.getColumnIndex(android.provider.DocumentsContract.Document.COLUMN_DOCUMENT_ID)
                val nameIdx = cursor.getColumnIndex(android.provider.DocumentsContract.Document.COLUMN_DISPLAY_NAME)
                val mimeIdx = cursor.getColumnIndex(android.provider.DocumentsContract.Document.COLUMN_MIME_TYPE)
                val sizeIdx = cursor.getColumnIndex(android.provider.DocumentsContract.Document.COLUMN_SIZE)
                val modIdx = cursor.getColumnIndex(android.provider.DocumentsContract.Document.COLUMN_LAST_MODIFIED)
                while (cursor.moveToNext()) {
                    val name = if (nameIdx >= 0) cursor.getString(nameIdx) ?: "" else ""
                    val mime = if (mimeIdx >= 0) cursor.getString(mimeIdx) ?: "" else ""
                    val isEpub = name.lowercase().endsWith(".epub") || mime == "application/epub+zip"
                    if (!isEpub) continue
                    val docId = if (idIdx >= 0) cursor.getString(idIdx) else null ?: continue
                    val docUri = android.provider.DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)
                    val item = JSObject()
                    item.put("name", name)
                    item.put("uri", docUri.toString())
                    if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) item.put("size", cursor.getLong(sizeIdx))
                    if (modIdx >= 0 && !cursor.isNull(modIdx)) item.put("lastModified", cursor.getLong(modIdx))
                    files.put(item)
                }
            }
            val result = JSObject()
            result.put("files", files)
            call.resolve(result)
        } catch (error: FileNotFoundException) {
            clearFolderUri()
            call.reject("La carpeta de EPUBs vinculada ya no existe o se movió. Vuelve a vincularla en Configuración > Sincronización.", error)
        } catch (error: SecurityException) {
            clearFolderUri()
            call.reject("No hay permiso para leer la carpeta de EPUBs. Vuelve a vincularla.", error)
        } catch (error: Exception) {
            call.reject("No se pudo listar la carpeta de EPUBs: ${error.message ?: "error desconocido"}", error)
        }
    }

    @PluginMethod
    fun readEpubFolderFile(call: PluginCall) {
        val uriString = call.getString("uri")
        if (uriString.isNullOrBlank()) {
            call.reject("Falta la referencia del archivo EPUB.")
            return
        }
        try {
            val uri = Uri.parse(uriString)
            val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                ?: throw IllegalStateException("No se pudo abrir el archivo")
            val name = displayName(uri) ?: call.getString("name") ?: "libro.epub"
            val response = JSObject()
            response.put("name", name)
            response.put("dataBase64", android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP))
            call.resolve(response)
        } catch (error: FileNotFoundException) {
            call.reject("El archivo EPUB ya no existe o se movió en la carpeta vinculada.", error)
        } catch (error: SecurityException) {
            call.reject("No hay permiso para leer el archivo EPUB. Vuelve a vincular la carpeta.", error)
        } catch (error: Exception) {
            call.reject("No se pudo leer el archivo EPUB: ${error.message ?: "error desconocido"}", error)
        }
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
