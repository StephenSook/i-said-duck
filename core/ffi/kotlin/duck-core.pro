# For the app's release build. JNA finds these classes by name while the app runs, so they must keep their names.
-keep class com.sun.jna.** { *; }
-keep class com.stephensookra.isaidduck.core.** { *; }
# Parts of JNA for a desktop. A phone never calls them.
-dontwarn java.awt.**
