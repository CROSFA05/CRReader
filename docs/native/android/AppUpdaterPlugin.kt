package com.CROsFa05.CRReader

import android.content.ClipData
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.ConnectException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException
import java.security.MessageDigest

@CapacitorPlugin(name = "AppUpdater")
class AppUpdaterPlugin : Plugin() {
    companion object {
        private const val GITHUB_REPO = "CROSFA05/CRReader"
        private const val LATEST_RELEASE_URL = "https://api.github.com/repos/$GITHUB_REPO/releases/latest"
    }

    private data class ReleaseAsset(
        val name: String,
        val url: String,
        val size: Long,
        val digest: String?
    )

    private data class ReleaseInfo(
        val version: String,
        val name: String,
        val url: String,
        val publishedAt: String,
        val notes: String,
        val asset: ReleaseAsset?
    )

    private fun JSONObject.text(key: String): String {
        if (!has(key) || isNull(key)) return ""
        return optString(key, "")
    }

    private fun normalizeVersion(raw: String): String {
        val cleaned = raw.trim().removePrefix("v").removePrefix("V")
        val match = Regex("""^\d+(?:\.\d+){0,3}""").find(cleaned)
        return match?.value ?: cleaned
    }

    private fun compareVersions(a: String, b: String): Int {
        val left = a.split(".").map { part -> part.takeWhile { it.isDigit() }.toIntOrNull() ?: 0 }
        val right = b.split(".").map { part -> part.takeWhile { it.isDigit() }.toIntOrNull() ?: 0 }
        val length = maxOf(left.size, right.size)
        for (index in 0 until length) {
            val x = left.getOrElse(index) { 0 }
            val y = right.getOrElse(index) { 0 }
            if (x != y) return x.compareTo(y)
        }
        return 0
    }

    private fun currentVersionName(): String {
        val ctx = getContext()
        return try {
            val packageInfo = ctx.packageManager.getPackageInfo(ctx.packageName, 0)
            packageInfo.versionName ?: "0.0.0"
        } catch (_: Exception) {
            "0.0.0"
        }
    }

    private fun parseSha256Digest(digest: String?): String? {
        if (digest == null) return null
        val trimmed = digest.trim()
        if (!trimmed.startsWith("sha256:", ignoreCase = true)) return null
        val hash = trimmed.substringAfter(':').trim().lowercase()
        return if (Regex("^[a-f0-9]{64}$").matches(hash)) hash else null
    }

    private fun friendlyError(error: Exception, fallback: String): String {
        return when (error) {
            is UnknownHostException -> "No se pudo conectar a GitHub. Revisa tu conexión a Internet."
            is ConnectException -> "No se pudo conectar a GitHub. Revisa tu conexión a Internet."
            is SocketTimeoutException -> "La conexión con GitHub tardó demasiado. Inténtalo de nuevo."
            else -> error.message?.takeIf { it.isNotBlank() } ?: fallback
        }
    }

    private fun readLatestRelease(): ReleaseInfo {
        val connection = (URL(LATEST_RELEASE_URL).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 15000
            readTimeout = 20000
            setRequestProperty("Accept", "application/vnd.github+json")
            setRequestProperty("User-Agent", "CRReader")
            setRequestProperty("X-GitHub-Api-Version", "2022-11-28")
        }
        try {
            val code = connection.responseCode
            if (code == 404) {
                throw IllegalStateException("No se encontró una versión publicada en GitHub.")
            }
            if (code == 403 || code == 429) {
                throw IllegalStateException(
                    "GitHub limitó temporalmente las comprobaciones. Inténtalo de nuevo más tarde."
                )
            }
            if (code != 200) {
                throw IllegalStateException("GitHub respondió con error $code.")
            }
            val body = connection.inputStream.bufferedReader().use { it.readText() }
            val json = JSONObject(body)
            val version = normalizeVersion(
                json.text("tag_name").ifBlank { json.text("name") }
            )
            if (version.isBlank() || !version.first().isDigit()) {
                throw IllegalStateException("La última versión no tiene un número de versión válido.")
            }
            val assets = json.optJSONArray("assets")
            var asset: ReleaseAsset? = null
            if (assets != null) {
                for (index in 0 until assets.length()) {
                    val item = assets.optJSONObject(index) ?: continue
                    val assetName = item.text("name")
                    if (!assetName.lowercase().endsWith(".apk")) continue
                    val candidate = ReleaseAsset(
                        name = assetName,
                        url = item.text("browser_download_url"),
                        size = item.optLong("size", 0L),
                        digest = if (item.isNull("digest")) {
                            null
                        } else {
                            item.text("digest").takeIf { it.isNotBlank() }
                        }
                    )
                    if (assetName.equals("CRReader-$version.apk", ignoreCase = true)) {
                        asset = candidate
                        break
                    }
                    if (asset == null) asset = candidate
                }
            }
            return ReleaseInfo(
                version = version,
                name = json.text("name").ifBlank { "CRReader $version" },
                url = json.text("html_url"),
                publishedAt = json.text("published_at"),
                notes = json.text("body").take(1200),
                asset = asset
            )
        } finally {
            connection.disconnect()
        }
    }

    @PluginMethod
    fun checkUpdate(call: PluginCall) {
        try {
            val currentVersion = currentVersionName()
            val release = readLatestRelease()
            val response = JSObject()
            response.put("currentVersion", currentVersion)
            response.put("latestVersion", release.version)
            response.put("hasUpdate", compareVersions(release.version, currentVersion) > 0)
            response.put("releaseName", release.name)
            response.put("releaseUrl", release.url)
            response.put("publishedAt", release.publishedAt)
            response.put("notes", release.notes)
            if (release.asset != null) {
                response.put("assetName", release.asset.name)
                response.put("assetUrl", release.asset.url)
                response.put("assetSize", release.asset.size)
                response.put("canAutoUpdate", release.asset.url.isNotBlank())
            } else {
                response.put("assetName", "")
                response.put("assetUrl", "")
                response.put("assetSize", 0L)
                response.put("canAutoUpdate", false)
            }
            response.put("platform", "android")
            call.resolve(response)
        } catch (error: Exception) {
            call.reject(friendlyError(error, "No se pudo comprobar si hay actualizaciones."), error)
        }
    }

    @PluginMethod
    fun downloadAndInstallUpdate(call: PluginCall) {
        try {
            val currentVersion = currentVersionName()
            val release = readLatestRelease()
            if (compareVersions(release.version, currentVersion) <= 0) {
                val response = JSObject()
                response.put("status", "up-to-date")
                response.put("currentVersion", currentVersion)
                response.put("version", release.version)
                call.resolve(response)
                return
            }
            val asset = release.asset
                ?: throw IllegalStateException(
                    "La última versión (${release.version}) no incluye un archivo APK para Android."
                )
            if (asset.url.isBlank()) {
                throw IllegalStateException("La descarga del APK no está disponible.")
            }
            val ctx = getContext()
            val updatesDir = File(ctx.cacheDir, "updates").apply { mkdirs() }
            val safeName = asset.name
                .replace(Regex("""[^A-Za-z0-9._-]"""), "_")
                .ifBlank { "CRReader-${release.version}.apk" }
            val apkFile = File(updatesDir, safeName)
            val expectedDigest = parseSha256Digest(asset.digest)
            var needsDownload =
                !apkFile.isFile ||
                    apkFile.length() <= 0L ||
                    (asset.size > 0L && apkFile.length() != asset.size)
            if (!needsDownload && expectedDigest != null) {
                needsDownload = try {
                    sha256(apkFile) != expectedDigest
                } catch (_: Exception) {
                    true
                }
            }
            if (needsDownload) {
                updatesDir.listFiles()?.forEach { entry ->
                    if (entry.name != safeName) entry.deleteRecursively()
                }
                downloadApk(asset, apkFile)
                if (asset.size > 0L && apkFile.length() != asset.size) {
                    apkFile.delete()
                    throw IllegalStateException(
                        "La descarga del APK está incompleta. Inténtalo de nuevo."
                    )
                }
                if (expectedDigest != null && sha256(apkFile) != expectedDigest) {
                    apkFile.delete()
                    throw IllegalStateException(
                        "El APK descargado no superó la verificación de integridad."
                    )
                }
            }
            val activity = getActivity()
                ?: throw IllegalStateException("La app no está en primer plano.")
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                !ctx.packageManager.canRequestPackageInstalls()
            ) {
                val settingsIntent = Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:${ctx.packageName}")
                )
                activity.runOnUiThread {
                    try {
                        activity.startActivity(settingsIntent)
                    } catch (_: Exception) {
                    }
                }
                val response = JSObject()
                response.put("status", "permission-required")
                response.put("version", release.version)
                call.resolve(response)
                return
            }
            val apkUri = FileProvider.getUriForFile(
                ctx,
                "${ctx.packageName}.fileprovider",
                apkFile
            )
            val installIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(apkUri, "application/vnd.android.package-archive")
                clipData = ClipData.newRawUri("apk", apkUri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            activity.runOnUiThread {
                try {
                    activity.startActivity(installIntent)
                    val response = JSObject()
                    response.put("status", "installing")
                    response.put("currentVersion", currentVersion)
                    response.put("version", release.version)
                    call.resolve(response)
                } catch (error: Exception) {
                    call.reject(
                        "No se pudo abrir el instalador de Android: ${error.message ?: "error desconocido"}",
                        error
                    )
                }
            }
        } catch (error: Exception) {
            call.reject(friendlyError(error, "No se pudo descargar la actualización."), error)
        }
    }

    private fun downloadApk(asset: ReleaseAsset, destination: File) {
        val tempFile = File(destination.parentFile, "${destination.name}.part")
        if (tempFile.exists()) tempFile.delete()
        val connection = (URL(asset.url).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 15000
            readTimeout = 30000
            instanceFollowRedirects = true
            setRequestProperty("User-Agent", "CRReader")
            setRequestProperty("Accept", "application/octet-stream")
        }
        try {
            val code = connection.responseCode
            if (code != 200) {
                throw IllegalStateException("No se pudo descargar el APK (error $code).")
            }
            val headerSize = connection.contentLengthLong
            val total = when {
                asset.size > 0L -> asset.size
                headerSize > 0L -> headerSize
                else -> -1L
            }
            var downloaded = 0L
            var lastPercent = Int.MIN_VALUE
            var lastEmitAt = 0L
            connection.inputStream.use { input ->
                FileOutputStream(tempFile).use { output ->
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        val read = input.read(buffer)
                        if (read <= 0) break
                        output.write(buffer, 0, read)
                        downloaded += read
                        val percent = if (total > 0L) {
                            ((downloaded * 100L) / total).toInt().coerceIn(0, 100)
                        } else {
                            -1
                        }
                        val now = System.currentTimeMillis()
                        if (percent != lastPercent &&
                            (now - lastEmitAt >= 150 || percent >= 100 || percent < 0)
                        ) {
                            lastPercent = percent
                            lastEmitAt = now
                            notifyProgress(percent, downloaded, total)
                        }
                    }
                }
            }
            if (downloaded <= 0L) {
                throw IllegalStateException("El APK descargado está vacío.")
            }
            if (destination.exists()) destination.delete()
            if (!tempFile.renameTo(destination)) {
                tempFile.copyTo(destination, overwrite = true)
                tempFile.delete()
            }
            notifyProgress(100, downloaded, total)
        } catch (error: Exception) {
            tempFile.delete()
            throw error
        } finally {
            connection.disconnect()
        }
    }

    private fun notifyProgress(percent: Int, downloaded: Long, total: Long) {
        val data = JSObject()
        data.put("percent", percent)
        data.put("downloadedBytes", downloaded)
        data.put("totalBytes", total)
        notifyListeners("updateProgress", data)
    }

    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val read = input.read(buffer)
                if (read <= 0) break
                digest.update(buffer, 0, read)
            }
        }
        return digest.digest().joinToString("") { byte -> "%02x".format(byte) }
    }
}
