import { AppProvider, useApp } from './store/AppContext';
import { Auth } from './modules/Auth';
import { Shell, Toaster, AlarmOverlay } from './components/Shell';
import { Dashboard } from './modules/Dashboard';
import { History } from './modules/History';
import { Events } from './modules/Events';
import { Device } from './modules/Device';
import { Lab } from './modules/Lab';
import { Onboarding } from './modules/Onboarding';
import { SimDrawer } from './components/SimDrawer';

function Screens() {
  const { user, tab, active } = useApp();
  if (!user) return <><Auth /><Toaster /></>;
  return (
    <>
      <Shell>
        <div key={`${tab}-${tab === 'inicio' ? '' : active?.id}`}>
          {tab === 'inicio' && <Dashboard />}
          {tab === 'historial' && <History />}
          {tab === 'eventos' && <Events />}
          {tab === 'dispositivo' && <Device />}
          {tab === 'laboratorio' && <Lab />}
        </div>
      </Shell>
      <SimDrawer />
      <Onboarding />
      <Toaster />
      <AlarmOverlay />
    </>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Screens />
    </AppProvider>
  );
}
