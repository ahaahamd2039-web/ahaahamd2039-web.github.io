import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AppProvider } from './store/AppContext';
import Sidebar from './components/Sidebar';
import EventsPage from './pages/EventsPage';
import EventDetailPage from './pages/EventDetailPage';
import GoodsPage from './pages/GoodsPage';
import CompaniesPage from './pages/CompaniesPage';
import StockPage from './pages/StockPage';
import SettingsPage from './pages/SettingsPage';

function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <div className="flex h-screen bg-bg text-primary overflow-hidden">
          <Sidebar />
          <main className="flex-1 flex flex-col overflow-hidden">
            <Routes>
              <Route path="/" element={<EventsPage />} />
              <Route path="/event" element={<EventDetailPage />} />
              <Route path="/goods" element={<GoodsPage />} />
              <Route path="/companies" element={<CompaniesPage />} />
              <Route path="/stock" element={<StockPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    </AppProvider>
  );
}

export default App;
