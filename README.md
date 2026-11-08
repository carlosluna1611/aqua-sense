# AquaSense

Visibilidad y tranquilidad sobre tus reservas de agua en tiempo real.

PWA (React + TypeScript + Tailwind CSS + Recharts + Lucide) para monitorear uno o varios tanques de agua con nodos IoT **ESP32 + JSN-SR04T**. Incluye un **Modo Simulación (Hardware Mock)** conmutable en vivo para la defensa académica antes de conectar el hardware definitivo.

## Ejecutar

```bash
npm install
npm run dev        # desarrollo: http://localhost:5173 (también accesible desde el teléfono en la misma red)
npm run build      # compila a dist/
npm run preview    # sirve la versión compilada (PWA + service worker): http://localhost:4173
```

### Enlaces directos para la exposición

| Enlace | Abre |
|---|---|
| `/#demo` | Cuenta demo (3 tanques, 30 días de historial) |
| `/#demo-grid` | Vista multitanque / condominio |
| `/#demo-sim` | Tablero con el simulador abierto |
| `/#demo-historial`, `/#demo-eventos`, `/#demo-dispositivo`, `/#demo-laboratorio` | Cada módulo |
| `/#demo-nuevo` | Asistente de vinculación de un tanque nuevo |

Cuenta demo: `demo@aquasense.app` / `demo1234` (o el botón **Acceso Rápido Demo**).

## Estructura

```
src/
  types.ts               Modelo de datos (usuarios, tanques, dispositivos, lecturas, eventos)
  lib/physics.ts         Catálogo comercial + fórmulas de los 3 métodos (A, B, C)
  lib/analytics.ts       Flujo inferido ΔV/Δt, autonomía 48 h, consumo diario, CSV
  lib/engine.ts          Motor del simulador, detector de eventos, buffer flash, generador de historial
  lib/seed.ts            Cuenta demo (Casa 1,000 L · Cisterna 3,000 L · Panadería 1,500 L)
  lib/deliverables.ts    Script SQL de Supabase + firmware C++ del ESP32 (generado por tanque)
  lib/platform.ts        Hash de contraseñas, sonido, notificaciones, cliente REST de Supabase
  store/AppContext.tsx   Estado global, persistencia offline (localStorage), acciones
  components/            Tanque animado SVG, shell, simulador, formulario de geometría
  modules/               Auth, Onboarding, Dashboard, History, Events, Device, Lab
public/                  manifest.webmanifest, sw.js (offline), icon.svg
```

## Conectar el hardware real

1. Cree un proyecto en Supabase y ejecute el script de **Laboratorio → Base de datos (SQL)**.
2. Registre el nodo: `insert into devices(code) values ('AQS-001');` y copie su `device_key`.
3. Vincule el dispositivo a su tanque (`update devices set tank_id = '…' where code = 'AQS-001';`).
4. Descargue el firmware de **Laboratorio → Código ESP32**, pegue URL, anon key y device_key, y cárguelo con Arduino IDE (librerías: WiFiManager, ArduinoJson 7).
5. En la app: **Laboratorio → Simulación y hardware**, guarde URL y anon key y elija **Hardware real**.

> Para que la app lea mediciones con la anon key sin iniciar sesión en Supabase, active la política opcional `demo lectura` incluida (comentada) en el script.
