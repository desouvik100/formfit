package com.souvikde.docsahayak.tools

import android.content.Context
import com.google.firebase.analytics.FirebaseAnalytics
import expo.modules.kotlin.modules.ModuleDefinitionBuilder

internal fun ModuleDefinitionBuilder.registerAnalytics(context: () -> Context) {
  fun preferences() = context().getSharedPreferences("docsahayak_analytics", Context.MODE_PRIVATE)
  AsyncFunction("analyticsEnabled") {
    preferences().getBoolean("enabled", false)
  }
  AsyncFunction("setAnalyticsEnabled") { enabled: Boolean ->
    val analytics = FirebaseAnalytics.getInstance(context())
    analytics.setAnalyticsCollectionEnabled(enabled)
    preferences().edit().putBoolean("enabled", enabled).apply()
  }
}
