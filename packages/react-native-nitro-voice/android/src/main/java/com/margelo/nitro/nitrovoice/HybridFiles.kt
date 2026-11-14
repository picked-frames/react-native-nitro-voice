package com.margelo.nitro.nitrovoice

import androidx.annotation.Keep
import com.facebook.proguard.annotations.DoNotStrip
import java.io.File

/**
 * Directory listing, so model-file resolution can live in TypeScript rather
 * than being duplicated across Swift and Kotlin — and so the library doesn't
 * need a filesystem peer dependency just to find a model file.
 */
@Keep
@DoNotStrip
class HybridFiles : HybridFilesSpec() {

  override fun list(dir: String): Array<String> {
    val f = File(dir)
    if (!f.isDirectory) return emptyArray()
    // Regular files only — subdirectories are probed via isDirectory().
    return f.listFiles()?.filter { it.isFile }?.map { it.name }?.toTypedArray()
      ?: emptyArray()
  }

  override fun isDirectory(path: String): Boolean = File(path).isDirectory
}
