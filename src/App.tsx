import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { WorkspaceStage } from './components/WorkspaceStage';
import { FoldexcWalletProvider } from './context/WalletProvider';
import { WorkspaceProvider } from './context/WorkspaceProvider';
import { BalanceProvider } from './context/BalanceProvider';
import { ChatSessionProvider } from './context/ChatSessionProvider';
import { MarketDataProvider } from './context/MarketDataProvider';
import { ThemeProvider } from './hooks/useTheme';
import PublicPay from './pages/PublicPay';
import NotFound from './pages/NotFound';

export default function App() {
  return (
    <ThemeProvider>
      <FoldexcWalletProvider>
        <BalanceProvider>
          <BrowserRouter>
            <WorkspaceProvider>
              {/* One AI session shared by the Chat workspace and the
                  floating command bar, and one market snapshot shared by
                  the ticker, watchlist and right rail. */}
              <ChatSessionProvider>
                <MarketDataProvider>
                  <AppShell>
                    <Routes>
                      {/* The four workspace surfaces — single or split pane */}
                      <Route path="/" element={<WorkspaceStage />} />
                      <Route path="/chat" element={<WorkspaceStage />} />
                      <Route path="/news" element={<WorkspaceStage />} />
                      <Route path="/markets" element={<WorkspaceStage />} />
                      <Route path="/explore" element={<WorkspaceStage />} />
                      <Route path="/trade" element={<WorkspaceStage />} />

                      {/* Public pay link — the payer never sees the workspace chrome */}
                      <Route path="/u/:username" element={<PublicPay />} />

                      <Route path="*" element={<NotFound />} />
                    </Routes>
                  </AppShell>
                </MarketDataProvider>
              </ChatSessionProvider>
            </WorkspaceProvider>
          </BrowserRouter>
        </BalanceProvider>
      </FoldexcWalletProvider>
    </ThemeProvider>
  );
}
