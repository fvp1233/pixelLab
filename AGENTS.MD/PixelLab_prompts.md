# PixelLab — el muro de píxeles dirigido por IA

**Supabase Builder Day × Codex Community · San Salvador · Powered by AI Labs**

## La idea en una frase

Un muro de pixel art en tiempo real donde **una IA es la directora de arte**: cada 3 minutos lanza un reto ("un cohete", "un robot tomando café"), dibuja una **plantilla guía** sobre una zona del muro, la sala entera la pinta desde el celular, y al final **la IA califica el resultado y lo critica** frente a todos.

**Qué lo hace distinto de wplace:**
- 🤖 **Director IA:** genera el tema y la plantilla de 16×16 de cada ronda.
- 🎯 **Rondas con tiempo:** 3 minutos para que toda la sala colabore en la misma zona.
- ✨ **Píxel correcto = carga gratis:** pintar el color exacto de la plantilla no gasta carga. Esto premia cooperar en vez de vandalizar.
- 🧑‍⚖️ **Crítico IA:** al terminar, calcula el % de precisión, nombra al MVP de la ronda y suelta una crítica de arte divertida en pantalla grande.
- 📺 **Modo proyector** con la marca del evento y AI Labs, QR, ranking y feed en vivo.

**Stack:** Vite + JavaScript + Supabase (Auth anónima, Postgres, RLS, RPC, Realtime, **Edge Functions**) + OpenAI API + Vercel.

---

## ✅ Checklist ANTES del evento (hoy)

- [ ] Cuenta de Supabase
- [ ] Cuenta de Vercel conectada a GitHub
- [ ] Node.js 18+ (`node -v`)
- [ ] Codex (o tu IA) con sesión iniciada
- [ ] **Una API key de OpenAI con saldo** (platform.openai.com). Los créditos de Codex no siempre incluyen API key; revísalo hoy. *Si no tienes, el proyecto igual funciona con plantillas y críticas de respaldo.*
- [ ] Anota qué modelo de OpenAI tienes disponible (lo vas a poner en `OPENAI_MODEL`)
- [ ] Inventa tu código de anfitrión, por ejemplo `pixellab2026` (para que solo tú lances rondas)
- [ ] Laptop y celular cargados

---

## ⏱️ Plan de tiempo

| Min | Fase | ¿Obligatoria? |
|---|---|---|
| 0–5 | Setup manual | ✅ |
| 5–15 | **Prompt 1** — Base de datos | ✅ |
| 15–40 | **Prompt 2** — Muro y canvas | ✅ |
| 40–60 | **Prompt 3** — Director IA (rondas, plantilla, crítico) | ⭐ Es tu diferenciador |
| 60–72 | **Prompt 4** — Modo proyector con marca del evento | ⭐ Es lo que gana votos |
| 72–82 | Deploy en Vercel + prueba en celular | ✅ |
| 82–90 | Ronda de prueba + ensayar demo | ✅ |

**Regla de oro:** si a los 60 minutos el Director IA no funciona, déjalo con las plantillas de respaldo (sin OpenAI) y sigue. Algo que funciona le gana a algo perfecto.

---

## 🛠️ Paso 0 — Setup manual (5 min)

1. Supabase → **New project**.
2. **Authentication → Sign In / Providers → Anonymous sign-ins → Activar**.
3. **Project Settings → API**: copia la *Project URL* y la *anon public key*.
4. **Edge Functions → Secrets** (o Project Settings → Edge Functions): agrega
   - `OPENAI_API_KEY` = tu key
   - `OPENAI_MODEL` = el modelo que tengas
   - `HOST_CODE` = tu código de anfitrión
5. Terminal:
   ```bash
   npm create vite@latest pixellab -- --template vanilla
   cd pixellab
   npm install
   npm install @supabase/supabase-js qrcode canvas-confetti
   ```
6. Archivo `.env`:
   ```
   VITE_SUPABASE_URL=tu_project_url
   VITE_SUPABASE_ANON_KEY=tu_anon_key
   ```
7. Abre la carpeta en Codex.

---

## 🧱 PROMPT 1 — Base de datos

```text
Estoy construyendo "PixelLab", un muro de pixel art colaborativo en tiempo real dirigido por IA, para el Supabase Builder Day × Codex Community San Salvador (powered by AI Labs). Usa Supabase. Escribe UN solo archivo SQL llamado supabase/schema.sql que yo pueda pegar completo en el SQL Editor de Supabase y ejecutar sin errores.

PALETA (fuente única de verdad, 16 colores, índice 0-f en hexadecimal):
0 #000000, 1 #ffffff, 2 #7f7f7f, 3 #c3c3c3, 4 #e81416, 5 #ffa500, 6 #faeb36, 7 #79c314,
8 #00a86b, 9 #487de7, a #4b369d, b #70369d, c #ff69b4, d #8b4513, e #00ffff, f #3ecf8e
Crea también src/palette.js que exporte este mismo arreglo en el mismo orden.

TABLAS
1. public.pixels: x int, y int (0-255 con CHECK), color text (CHECK hex '^#[0-9a-fA-F]{6}$'), user_id uuid not null, updated_at timestamptz default now(), primary key (x, y).
2. public.players: user_id uuid pk references auth.users on delete cascade, charges int default 10, last_refill timestamptz default now(), pixels_placed int default 0.
3. public.rounds (rondas del Director IA):
   id bigserial pk, theme text not null, critic text, zone_x int not null, zone_y int not null, size int default 16,
   stencil jsonb not null  → arreglo de 16 strings de 16 caracteres; cada carácter es un índice de la paleta '0'-'f' o '.' (= libre, no cuenta),
   status text default 'active' check (status in ('active','judged')),
   score int, mvp text, starts_at timestamptz default now(), ends_at timestamptz not null.

RLS
- RLS activado en las 3 tablas.
- pixels y rounds: SELECT público (anon y authenticated). Sin políticas de escritura.
- players: cada usuario lee solo su fila. Sin políticas de escritura.

SISTEMA DE CARGAS (como wplace): máximo 10, se regenera 1 cada 15 s, calculado en Postgres con charges + last_refill. Si está lleno, el reloj arranca de nuevo al gastar.

FUNCIONES (security definer + set search_path = public donde toquen players o escriban)
1. place_pixel(p_x int, p_y int, p_color text) returns json
   - Falla si auth.uid() es null. Crea la fila de players si no existe. SELECT ... FOR UPDATE de la fila del jugador.
   - BONUS: si hay una ronda activa (status='active' y now() < ends_at), el píxel cae dentro de su zona, y p_color es igual al color de la plantilla en esa celda (celda distinta de '.'), entonces NO gasta carga y devuelve bonus:true.
   - Si no es bonus y las cargas son < 1 → {ok:false, charges:0, next_in}.
   - Si procede: upsert del píxel, resta carga (si no es bonus), suma 1 a pixels_placed.
   - Devuelve {ok:true, charges, next_in, bonus}.
2. my_status() returns json → {charges, next_in, pixels_placed}, sin gastar.
3. get_board() returns json → todo el muro como [[x,y,"#color"],...] con json_agg en UNA respuesta (la API REST solo da 1000 filas por defecto). '[]' si está vacío.
4. leaderboard(p_limit int default 10) returns table(player text, pixels int) → 'Pintor-' + primeros 4 caracteres del user_id, ordenado por pixels_placed.
5. round_score(p_round_id bigint) returns json → compara cada celda no-'.' de la plantilla con el píxel actual del muro en (zone_x + col, zone_y + fila). Devuelve {score: % entero de celdas correctas, matched, total, mvp: 'Pintor-xxxx' del usuario con más píxeles correctos pintados entre starts_at y ends_at, o null}.

PERMISOS
- place_pixel y my_status: revoke de public y anon; grant a authenticated.
- get_board y leaderboard: grant a anon y authenticated.
- round_score: revoke de public, anon y authenticated (solo service_role la usa desde la Edge Function).

REALTIME: agrega public.pixels y public.rounds a la publicación supabase_realtime.

IMPORTANTE: funciones auxiliares que usan now() deben ser STABLE o VOLATILE, nunca IMMUTABLE. Usa create or replace / if not exists para poder re-ejecutar. Comentarios en español.
```

**Verifica:** pega en Supabase → Run → *Success*. Deben existir `pixels`, `players` y `rounds`.

---

## 🎨 PROMPT 2 — Muro y canvas

```text
Construye el frontend de PixelLab en este proyecto Vite vanilla JavaScript. Ya instalé @supabase/supabase-js, qrcode y canvas-confetti. Credenciales en .env (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY). La base de datos está en supabase/schema.sql y la paleta en src/palette.js.

Reemplaza el ejemplo de Vite. Archivos: src/supabase.js (cliente), src/canvas.js (render, zoom, pan, overlays), src/main.js (UI y lógica).

AUTENTICACIÓN: si no hay sesión, supabase.auth.signInAnonymously(). Sin pantallas de login.

MURO
- 256x256 lógico, fondo blanco. Canvas fuera de pantalla de 256x256 escalado al canvas visible con imageSmoothingEnabled=false.
- Canvas visible a pantalla completa, se adapta al redimensionar.
- Carga inicial con supabase.rpc('get_board').
- Deja preparada en canvas.js una capa de overlay (función setOverlay) que se dibuje encima del muro, para usarla después con la plantilla de la IA.

NAVEGACIÓN (mouse y dedos)
- Zoom con rueda centrado en el cursor y pinch con dos dedos. Mínimo: muro completo en pantalla. Máximo: 1 píxel ≈ 40 px.
- Arrastrar para mover. Solo es clic si el puntero se movió < 5 px.
- Pointer Events + touch-action: none.
- Con zoom alto (> 8 px por píxel): cuadrícula sutil y vista previa del color bajo el cursor.

PINTAR
- Paleta de 16 colores de src/palette.js en una barra inferior flotante; el seleccionado bien marcado.
- Clic → pinta en local (optimista) y llama rpc('place_pixel', {p_x, p_y, p_color}).
- ok:false o error → revierte y toast "Sin cargas — próxima en Xs".
- bonus:true → toast "✨ ¡Exacto! Carga gratis".

CARGAS: "🎨 7/10 · +1 en 12s" con cuenta regresiva local cada segundo; usa my_status() al iniciar y la respuesta de place_pixel después; re-sincroniza cada 30 s. Con 0 cargas la paleta se ve deshabilitada.

TIEMPO REAL: canal 'wall' con postgres_changes en public.pixels → pinta píxeles de otros. Indicador "● En vivo" verde/gris según el estado del canal.

INTERFAZ: arriba a la izquierda "PixelLab" y coordenadas (x, y). Tema oscuro moderno, barra flotante semitransparente con blur, bordes redondeados, system-ui. Debe verse bien en celular vertical. Sin librerías de UI.

Al terminar dime cómo correrlo y qué probar.
```

**Verifica:** `npm run dev`, dos pestañas, pinta en una y aparece en la otra. Gasta 10 cargas y debe bloquearte.

---

## 🤖 PROMPT 3 — Director IA

```text
Agrega el "Director IA" de PixelLab: rondas de 3 minutos donde una IA elige un tema, diseña una plantilla de pixel art de 16x16 en una zona del muro, la sala la pinta y al final la IA la califica y critica. La tabla rounds y la función round_score ya existen (ver supabase/schema.sql).

1) EDGE FUNCTION supabase/functions/director/index.ts (Deno, sin dependencias raras; usa fetch directo a la API de OpenAI y el cliente de supabase-js desde esm.sh o npm:)
- Responde CORS (OPTIONS) para llamadas desde el navegador.
- Body: { action: 'start' | 'judge', host_code: string }. Si host_code !== Deno.env.get('HOST_CODE') → 403.
- Usa SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (ya existen en el entorno), OPENAI_API_KEY y OPENAI_MODEL.
- action 'start':
  - Si ya hay una ronda activa con ends_at en el futuro, devuélvela.
  - Pide a OpenAI (chat completions con response_format json_object) un JSON {theme, stencil}. System prompt: "Eres la directora de arte de PixelLab, un muro de pixel art colaborativo en el Supabase Builder Day × Codex Community San Salvador, powered by AI Labs. Elige un tema divertido, simple y MUY reconocible en 16x16 (tecnología, IA, comida, animales, cultura salvadoreña ocasionalmente). theme: máximo 5 palabras en español. stencil: 16 strings de 16 caracteres usando solo los índices de paleta 0-f y '.' para fondo libre. Usa siluetas claras, pocos colores (3-5), y deja al menos 40% en '.'." Incluye la paleta con nombres de colores en el prompt. Pasa en el mensaje los temas de las últimas 5 rondas para no repetir.
  - Valida: exactamente 16 filas de 16 caracteres, solo [0-9a-f.]. Si falla, reintenta 1 vez; si vuelve a fallar o no hay OPENAI_API_KEY, usa una de 3 plantillas de respaldo hardcodeadas (corazón, cohete, carita feliz).
  - Zona: elige zone_x, zone_y aleatorios múltiplos de 16 dentro de 0-240, evitando las zonas de las últimas 5 rondas.
  - Inserta la ronda con ends_at = now + 3 minutos (constante ROUND_MINUTES) y devuélvela.
- action 'judge':
  - Toma la última ronda activa. Llama rpc('round_score', {p_round_id}).
  - Pide a OpenAI una crítica de arte de 1-2 oraciones en español, divertida y exagerada como crítico de museo, según el tema y el score (si score < 40 que sea dramática, si > 80 que sea épica). Respaldo sin IA: 3 frases predefinidas según el rango de score.
  - Actualiza la ronda: status='judged', score, critic, mvp. Devuélvela.
- Maneja errores con mensajes claros y console.error.

2) FRONTEND (modo normal)
- Al cargar, lee la última ronda (select * from rounds order by id desc limit 1). Suscríbete con Realtime a cambios en public.rounds.
- Si hay ronda activa:
  - Banner arriba: "🎯 Reto IA: {theme} · 2:31" con cuenta regresiva.
  - Dibuja en el overlay del canvas el contorno de la zona (punteado y pulsante) y la plantilla semitransparente (35% de opacidad) usando la paleta; las celdas '.' no se dibujan.
  - Botón flotante "👁 Guía" para mostrar/ocultar la plantilla.
  - Botón "📍 Ir al reto" que hace zoom y centra la zona.
- Cuando la ronda cambia a 'judged': tarjeta modal con el score grande (%), la crítica de la IA, el MVP, y confeti (canvas-confetti) si el score ≥ 70. Se cierra sola a los 8 segundos.

3) INSTRUCCIONES: al final dime exactamente cómo desplegar la función de 2 formas: (a) Supabase Dashboard → Edge Functions → Deploy a new function → Via Editor, nombre "director", pegar el código; (b) CLI con npx supabase functions deploy director. Y cómo probarla con curl.
```

**Verifica:** despliega la función, luego en la consola del navegador o con curl llama `start` con tu `HOST_CODE`. Debe aparecer el banner, la zona y la plantilla en todas las pestañas.

Rescate:
```text
La Edge Function director devuelve este error: [PEGA EL ERROR DE LOS LOGS DE SUPABASE]. Corrígela.
```
```text
La plantilla de la IA sale fea o ilegible. Mejora el system prompt con 2 ejemplos de stencils de 16x16 bien hechos (por ejemplo un corazón y un hongo) para guiar el formato.
```

---

## 📺 PROMPT 4 — Modo proyector con marca del evento

```text
Agrega el "modo proyector" de PixelLab para la pantalla grande. Se activa con ?tv en la URL. Si además trae &host=CODIGO, se activan los controles de anfitrión (ese código se manda como host_code a la Edge Function director).

LAYOUT (oscuro, tipografía grande, legible desde lejos):
- Header: "PixelLab" grande + subtítulo "Supabase Builder Day × Codex Community · San Salvador". A la derecha, texto "Powered by AI Labs" (pon los textos de marca en constantes al inicio de un archivo src/brand.js para poder editarlos).
- Izquierda (~70%): el muro completo ajustado a la pantalla, con el overlay de la ronda activa, sin paleta ni cargas, sin poder pintar.
- Derecha (~30%), de arriba a abajo:
  1. Tarjeta de ronda: "🎯 {theme}", cuenta regresiva gigante, y "Precisión en vivo: 63%" calculada en el cliente comparando la plantilla con el muro cada vez que llega un píxel. Una mini vista ampliada de la zona del reto.
  2. QR GRANDE (librería qrcode) a la URL actual sin parámetros, con "Escanea y pinta 🎨".
  3. "👥 N pintando ahora" con Realtime Presence en el canal 'presence-wall' (los clientes normales hacen track al entrar).
  4. Top 5 con rpc('leaderboard', {p_limit: 5}) cada 5 s.
  5. Feed de los últimos 5 píxeles por Realtime: cuadrito de color + "Pintor-xxxx pintó (x, y)", con animación de entrada.
- Cada píxel que llega hace un flash brillante de 600 ms en su posición.

CONTROLES DE ANFITRIÓN (solo con &host=):
- Botón "🤖 Nueva ronda IA" → invoca director con action 'start'.
- Cuando la cuenta regresiva llega a 0, el modo TV llama automáticamente director con action 'judge' (solo una vez por ronda).
- Toggle "Auto": si está activo, 10 segundos después de mostrar el resultado lanza otra ronda sola.

RESULTADO DE RONDA en TV: pantalla completa por 10 s con el tema, el score gigante con animación de conteo de 0 al valor, la crítica de la IA en tipografía grande estilo cita, el MVP, y confeti si score ≥ 70.

No rompas el modo normal.
```

---

## ✨ PROMPT 5 (opcional, solo si te sobra tiempo) — Pulido

```text
Pulido final de PixelLab, sin cambiar la lógica que ya funciona:
1. Pantalla de bienvenida en la primera visita (localStorage dentro de try/catch): "La IA lanza retos cada 3 minutos. Pinta el color exacto de la guía y no gastas carga. 10 cargas, +1 cada 15 s." Botón "¡A pintar!".
2. navigator.vibrate(10) al pintar (si existe); vibración doble en bonus.
3. Animación "pop" en el píxel recién pintado.
4. Botón "⤢" para recentrar el muro.
5. Meta viewport con user-scalable=no y overscroll-behavior: none.
6. Título "PixelLab" y favicon SVG de cuadrícula 2x2 de colores.
7. Indicador "● Sin conexión" en rojo si se cae Realtime. Revisa la consola por errores.
```

---

## 🚀 Deploy en Vercel (10 min)

1. Verifica que `.env` esté en `.gitignore`. Luego:
   ```bash
   git init && git add . && git commit -m "PixelLab"
   gh repo create pixellab --public --source=. --push
   ```
2. Vercel → **Add New Project** → importa el repo (framework Vite).
3. Variables: `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
4. **Deploy**. Prueba en el celular.
5. En la laptop que proyectas abre: `https://tu-url.vercel.app/?tv&host=TU_CODIGO`

Alternativa rápida: `npm i -g vercel` → `vercel` → `vercel --prod`.

---

## 🎤 Guion de demo (90 segundos)

1. **Proyecta el modo TV** con una ronda ya juzgada en el muro (ensáyala en los minutos 82–90).
2. *"Esto es PixelLab: un muro de píxeles donde la directora de arte es una IA. Saquen el celular y escaneen. No hay registro."*
3. Presiona **🤖 Nueva ronda IA** en vivo. *"La IA acaba de decidir que vamos a dibujar… [tema]. Tienen 3 minutos. Si pintan el color exacto de la guía, no gastan carga."*
4. Mientras pintan, explica en 3 frases:
   - *"Login anónimo de Supabase y cada píxel viaja por Realtime a todas las pantallas."*
   - *"Las cargas y el bonus se validan en Postgres con RLS; no se puede hacer trampa desde el navegador."*
   - *"Una Edge Function le pide a la IA el tema y la plantilla, y al final calcula la precisión en SQL y genera la crítica."*
5. Si el tiempo de demo es corto, juzga antes de tiempo o deja que la sala vea la precisión en vivo subir.
6. Cierra con el resultado y la crítica de la IA en pantalla grande. *"Hecho solo, en 90 minutos, powered by AI Labs y Supabase."*

> Tip: pregunta a los organizadores cuánto dura cada demo. Si es menos de 3 minutos, cambia `ROUND_MINUTES` a 1 antes de presentar.

---

## 🆘 Problemas comunes

| Problema | Solución |
|---|---|
| `signInAnonymously` falla | Activa Anonymous sign-ins |
| Solo cargan 1000 píxeles | Usa `rpc('get_board')`, no `select()` |
| Realtime no llega | `alter publication supabase_realtime add table public.pixels, public.rounds;` |
| `permission denied for function` | Falta un `grant execute ... to authenticated` |
| La Edge Function da 403 | El `host` de la URL no coincide con el secret `HOST_CODE` |
| La Edge Function da error de CORS | Falta responder el `OPTIONS` con headers CORS |
| La IA devuelve plantillas rotas | Usa el prompt de rescate con ejemplos; las de respaldo siempre funcionan |
| Funciona local pero no en Vercel | Faltan variables de entorno en Vercel; redeploy |
