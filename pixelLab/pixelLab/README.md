# PixelLab

Un mural colaborativo de pixel art con dirección de arte IA para el Supabase Builder Day × Codex Community · San Salvador.

## Demo local

La aplicación abre en modo demo cuando no encuentra las variables de Supabase. Ese modo incluye un muro precargado, rondas, cargas, guía, feed, ranking y modo proyector, sin crear cuentas ni guardar datos.

Desde esta carpeta:

~~~powershell
npm.cmd install
npm.cmd run dev -- --host 0.0.0.0
~~~

Abre la dirección local de Vite. Agrega ?tv al final para abrir el modo proyector. El QR apunta a la dirección actual sin parámetros; para que los celulares entren a una demo local, usa la dirección LAN que muestra Vite.

## Conectar Supabase

1. Crea un proyecto de Supabase y habilita los inicios de sesión anónimos en Authentication → Sign In / Providers.
2. En SQL Editor, pega y ejecuta el archivo supabase/schema.sql.
3. Si el proyecto tiene la configuración de Data API que requiere exponer tablas explícitamente, verifica que el esquema public esté expuesto. El SQL ya entrega acceso de lectura con RLS y restringe las escrituras a las RPC.
4. Copia .env.example como .env y agrega la URL y la clave **publicable** del proyecto:

   ~~~env
   VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ~~~

   También se acepta la clave heredada en VITE_SUPABASE_ANON_KEY. Nunca pongas una clave service_role, sb_secret, OPENAI_API_KEY o el código de anfitrión en las variables VITE_.

5. Reinicia Vite. La app inicia una sesión anónima, carga el muro y suscribe píxeles, rondas y presencia en tiempo real.

## Función Director IA

La función está en supabase/functions/director/index.ts. Usa credenciales de servicio solo dentro del entorno Edge Function. Configura estos secretos desde Supabase Dashboard → Edge Functions → Secrets:

- HOST_CODE: código para los controles del proyector.
- OPENAI_API_KEY: opcional. Sin esta clave se usan plantillas y críticas de respaldo.
- OPENAI_MODEL: modelo disponible en tu cuenta; también es opcional si se usarán los respaldos.

Después despliega la función director desde el Dashboard o con Supabase CLI. Abre la app con ?tv y pulsa **Soy anfitrión** para ingresar el código. El código se conserva solo en sessionStorage de esa pestaña y nunca aparece en la URL o en el QR.

## Decisiones de datos

- Los índices de stencil y los tonos hexadecimales se validan contra la misma paleta de 16 colores.
- place_pixel valida coordenadas, color, cargas y el bonus desde Postgres.
- pixellab_private.round_contributions conserva los aciertos individuales para poder nombrar un MVP aunque el pixel de la pared se sobrescriba después.
- round_score solo puede ejecutarse con el rol de servicio. La función Director la invoca para juzgar el resultado.
- Las tablas pixels y rounds se añaden a supabase_realtime desde el esquema SQL.

## Vercel

Configura VITE_SUPABASE_URL y VITE_SUPABASE_PUBLISHABLE_KEY como variables del proyecto. OPENAI_API_KEY, OPENAI_MODEL y HOST_CODE pertenecen a los secretos de Supabase Edge Functions, no a Vercel. Mantén .env fuera del repositorio.
