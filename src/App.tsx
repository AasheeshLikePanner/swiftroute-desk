import { Route, Routes } from 'react-router-dom';
import { ToastProvider } from './ui/Toast';
import Desk from './ui/Desk';
import RiderPhone from './ui/RiderPhone';
import HowItWorks from './ui/HowItWorks';
import Problem from './ui/Problem';

export function App() {
  return (
    <ToastProvider>
      <Routes>
        <Route path="/" element={<Desk />} />
        <Route
          path="/rider"
          element={
            <div className="rider-page">
              <RiderPhone />
            </div>
          }
        />
        <Route path="/how-it-works" element={<HowItWorks />} />
        <Route path="/problem" element={<Problem />} />
        <Route path="*" element={<Desk />} />
      </Routes>
    </ToastProvider>
  );
}
