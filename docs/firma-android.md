# Firma del APK

Hasta la 1.5 el APK se firmó con la clave debug. A partir de ahora se rota a una clave propia
con el linaje de firma de Android: se actualiza encima, **sin desinstalar ni perder datos**.

- Android 9 o superior ve la clave nueva.
- Android 6 a 8.1 sigue viendo la antigua, así que la rotación no les protege.
- Cada release necesita las dos claves y el linaje. Guarda copia de los tres fuera del equipo:
  si pierdes alguno, no podrás publicar actualizaciones compatibles.

Probado en emuladores con Android 11 y 14. Sin probar en Android 6 a 9.

## Una sola vez

Fuera del repositorio (keytool y apksigner piden las contraseñas; `apksigner` está en
`$ANDROID_HOME/build-tools/<versión>/`):

```sh
keytool -genkeypair -keystore kairos-release.keystore -alias kairos \
  -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Kairos"

apksigner rotate --out kairos.linaje \
  --old-signer --ks ~/.android/debug.keystore --ks-key-alias androiddebugkey \
  --new-signer --ks kairos-release.keystore --ks-key-alias kairos

keytool -list -v -keystore kairos-release.keystore -alias kairos | grep SHA256:
```

## En GitHub (Settings > Secrets and variables > Actions)

| Nombre | Tipo | Contenido |
|---|---|---|
| `ANDROID_KEYSTORE_BASE64` | secreto | clave antigua (ya existe) |
| `ANDROID_NEW_KEYSTORE_BASE64` | secreto | `base64 -w0 kairos-release.keystore` |
| `ANDROID_NEW_KEYSTORE_PASSWORD` | secreto | contraseña del keystore nuevo |
| `ANDROID_NEW_KEY_ALIAS` | secreto | `kairos` |
| `ANDROID_NEW_KEY_PASSWORD` | secreto | contraseña de la clave nueva |
| `ANDROID_LINEAGE_BASE64` | secreto | `base64 -w0 kairos.linaje` |
| `ANDROID_NEW_CERT_SHA256` | variable | huella SHA256 de la clave nueva |

Si falta algo, el workflow falla y no publica.

## Versiones

La siguiente tiene que ser mayor que 1.5 (`versionCode` mayor que 10500). Una vez publicada
una versión rotada, no se puede volver a publicar solo con la clave antigua.

## Google Drive

Si activas el acceso con Google en Android con un cliente OAuth ligado a la huella del
certificado, añade la huella nueva.
