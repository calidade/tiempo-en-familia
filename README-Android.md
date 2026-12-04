# Tiempo en familia para Android

Proyecto Android basado en la web original de Calidade (commit 1afc913). Los
archivos que se empaquetan en Android están en app/src/main/assets. El plan
funciona sin conexión. Android abre los enlaces informativos en el navegador y
gestiona el selector de archivos y el diálogo de impresión.

Abre este directorio en Android Studio con el SDK 36 y JDK 17 o 21. En Windows,
ejecuta gradlew.bat assembleDebug para una compilación local. Para compilar con
la clave de subida original, configura FAMILIA_SIGNING_FILE con la ruta del
archivo PKCS12 y FAMILIA_SIGNING_PASSWORD con su contraseña. El alias es upload.
Ejecuta gradlew.bat assembleRelease bundleRelease. Para futuras subidas,
incrementa versionCode en app/build.gradle.

Para una actualización conserva el identificador es.calidade.tiempoenfamilia y
usa la clave de subida registrada en Play Console.
