// The Kotlin side of the Rust core, on its own. No phone and no Android tools are needed to test it.
//
//   bash core/ffi/build.sh                                     on Linux: writes the bridge and builds the core
//   apps/android/gradlew -p core/ffi/kotlin test               needs JAVA_HOME to be a JDK 21
pluginManagement {
    repositories {
        mavenCentral()
        gradlePluginPortal()
    }
    // The same versions as apps/android/gradle/libs.versions.toml.
    plugins {
        kotlin("jvm") version "2.5.0"
        kotlin("plugin.serialization") version "2.5.0"
    }
}
dependencyResolutionManagement {
    repositories { mavenCentral() }
}
rootProject.name = "duck-core"
