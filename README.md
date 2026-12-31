# AnimeVault
Perfiles compartidos con PIN. Sin correos ni registro.

## Configurar Firebase (una vez)
1. Authentication > Método de acceso > Anónimo > Habilitar.
2. Authentication > Configuración > Dominios autorizados: agrega `TUUSUARIO.github.io`.
3. Firestore Database > Reglas: pega `firebase/firestore.rules` y publica.

## Cómo sincroniza
- Todo se lee del teléfono; no hay consultas periódicas.
- Tus cambios se suben con cualquier conexión.
- Con datos (o en iPhone) solo se revisa tu perfil al entrar, como máximo cada 10 minutos.
- Con wifi detectado se actualizan todos los perfiles. En iPhone hay un botón manual.
- «Modo sin datos» detiene sincronización, búsquedas y descargas.

## Privacidad
El PIN evita ediciones accidentales, no protege la base de datos. Comparte el enlace solo con personas de confianza.
