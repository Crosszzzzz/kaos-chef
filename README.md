# Kaos Chef — Cooperativo 3D

Juego cooperativo 3D estilo Overcooked para **hasta 4 chefs reales**: cocina, pica, lava platos, esquiva la lava, sobrevive al Jefe Espagueti y coordina al equipo por **chat de voz WebRTC**. Incluye 3 niveles de 60 segundos, un Administrador que inicia y termina cada nivel, evaluación entre jugadores y tabla analítica final con radar y exportación CSV.

## Demo pública

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Crosszzzzz/kaos-chef)

- El servicio corre en **Render** (plan gratuito, con WebSockets). Si nadie jugó en los últimos 15 minutos, la primera carga puede tardar ~1 minuto en despertar.
- El chat de voz usa **WebRTC P2P** (audio directo entre navegadores, señalizado por el WebSocket de la sala). Hay que abrir el link por **HTTPS**, permitir el micrófono y usar Chrome, Edge o Firefox. La tecla `M` prende/apaga el micrófono.

## Cómo jugar con amigos

1. Un jugador toca **Crear partida** en la pantalla de inicio: es el anfitrión (espectador, no juega como chef), elige el nivel y toca **Iniciar partida**.
2. El resto toca **Jugar** (o abre `?room=CODIGO` para entrar directo a una sala) y espera en la sala de espera.
3. Compartí el **código de sala** (botón de nombre/sala en la pantalla de inicio) o el link con `?room=CODIGO`. Hasta 4 chefs reales por sala, sin bots.
4. Tocá el botón **Voz** (o `M`) para activar tu micrófono. En la sala de espera y en el HUD vas a ver `Hablando (N)` y los chefs muestran un indicador cuando hablan.
5. El admin puede **Terminar nivel** en cualquier momento; luego se abre la evaluación del equipo y la tabla analítica para lanzar el siguiente nivel.
6. Cualquier jugador puede tocar **Salir** en el HUD, la sala de espera o las pantallas de evaluación para volver a la pantalla principal.

## Controles

| Tecla | Acción |
| --- | --- |
| `W A S D` / flechas | Mover chef |
| `E` / `Espacio` | Usar estación / recoger / soltar / entregar |
| `Shift` | Dash |
| `C` | Ping `¡Aquí!` |
| `M` | Activar / silenciar micrófono |
| `P` / `Esc` | Pausa (solo admin) |

## Stack

- React 19 + Vite 8 + TypeScript + Tailwind CSS 4
- Three.js (escena 3D, modelos y texturas procedurales, jefe y efectos)
- Express + `ws` (servidor autoritativo de salas a 30 Hz y señalización)
- WebRTC mesh con patrón *perfect negotiation* (voz P2P, STUN público)

## Desarrollo local

Requisitos: Node.js 22.12+.

```bash
npm install
npm run dev
# http://localhost:3000
```

Build de producción:

```bash
npm run build
NODE_ENV=production npm start
```

## Pruebas y verificación

```bash
npm run lint   # TypeScript
npm test       # reglas de juego y niveles (node:test)
npm run build  # bundle cliente + servidor
```

## Despliegue en Render

El repo incluye `render.yaml` (Blueprint) con el servicio `kaos-chef`:

- Build: `npm install --include=dev && npm run build`
- Start: `npm start`
- Health check: `/api/health`
- Plan gratuito, región Virginia, `NODE_ENV=production`

Con el botón **Deploy to Render** se crea el servicio automáticamente al conectar la cuenta de GitHub. Cada push a `main` redeploya.

## Estructura

```text
server.ts                 Servidor Express + WebSocket (salas, ciclo de nivel del admin, simulación 30 Hz, señalización WebRTC)
src/shared/               Tipos, niveles, reglas de juego compartidas y tests
src/game/                 Motor 3D (KitchenEngine), modelos, texturas, audio procedural y chat de voz
src/components/           Pantallas de inicio, HUD, panel Admin, evaluación, analítica y ayuda
render.yaml               Blueprint de Render
```

## Créditos

Enrique Cuellar — desarrollo (Three.js).
