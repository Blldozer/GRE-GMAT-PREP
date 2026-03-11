import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { ProtectedRoute } from './components/ProtectedRoute'
import { Layout } from './components/Layout'
import { Login } from './pages/Login'
import Dashboard from './pages/Dashboard'
import Diagnostic from './pages/Diagnostic'
import Setup from './pages/Setup'
import MiniDrill from './pages/MiniDrill'
import CheckpointTest from './pages/CheckpointTest'
import Quiz from './pages/Quiz'
import SectionSim from './pages/SectionSim'
import VocabReview from './pages/VocabReview'
import Analytics from './pages/Analytics'
import QuestionEntry from './pages/QuestionEntry'

// Sacred space: auth only, no Layout chrome
function ProtectedMinimal({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute>
      {children}
    </ProtectedRoute>
  )
}

// Full chrome: auth + Layout with nav
function ProtectedPage({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute>
      <Layout>{children}</Layout>
    </ProtectedRoute>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />

        {/* Full chrome pages */}
        <Route path="/" element={<ProtectedPage><Dashboard /></ProtectedPage>} />
        <Route path="/setup" element={<ProtectedPage><Setup /></ProtectedPage>} />
        <Route path="/analytics" element={<ProtectedPage><Analytics /></ProtectedPage>} />
        <Route path="/vocab" element={<ProtectedPage><VocabReview /></ProtectedPage>} />
        <Route path="/quiz" element={<ProtectedPage><Quiz /></ProtectedPage>} />
        <Route path="/admin/questions" element={<ProtectedPage><QuestionEntry /></ProtectedPage>} />

        {/* Sacred space: no header/nav */}
        <Route path="/diagnostic" element={<ProtectedMinimal><Diagnostic /></ProtectedMinimal>} />
        <Route path="/drill/:nodeId" element={<ProtectedMinimal><MiniDrill /></ProtectedMinimal>} />
        <Route path="/checkpoint" element={<ProtectedMinimal><CheckpointTest /></ProtectedMinimal>} />
        <Route path="/simulation" element={<ProtectedMinimal><SectionSim /></ProtectedMinimal>} />
      </Routes>
    </BrowserRouter>
  )
}
