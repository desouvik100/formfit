package com.souvikde.docsahayak.tools

import android.content.Context
import expo.modules.kotlin.modules.ModuleDefinitionBuilder

// No Firebase SDK or switch in builds without an Android config.
internal fun ModuleDefinitionBuilder.registerAnalytics(context: () -> Context) = Unit
