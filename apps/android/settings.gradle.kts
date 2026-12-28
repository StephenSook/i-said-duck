// The I Said Duck app for Android. Open this folder in IntelliJ IDEA, or work from the command line.
//
//   export JAVA_HOME=<a JDK 21>  ANDROID_HOME=<the Android SDK>
//   ./gradlew check                      rules, words and the whole loop on this computer, no phone needed
//   ./gradlew installDebug               put it on a phone
//   ./gradlew connectedDebugAndroidTest  the same loop on a real phone
//   ./gradlew assembleRelease            the small build. It is unsigned until a key is set, see app/build.gradle.kts
pluginManagement {
    repositories {
        google()
        maven("https://maven-central.storage-download.googleapis.com/maven2/")
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode = RepositoriesMode.FAIL_ON_PROJECT_REPOS
    repositories {
        google()
        // Google's own copy of Maven Central. Maven Central refuses GitHub's computers when many of them ask at once.
        maven("https://maven-central.storage-download.googleapis.com/maven2/")
        mavenCentral()
    }
}
rootProject.name = "i-said-duck"
include(":room", ":app", ":nearby", ":core")
project(":core").projectDir = rootDir.resolve("../../core/ffi/kotlin")
