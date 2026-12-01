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
import DocsWorkspace from './pages/DocsWorkspace';
import LegalPage from './pages/LegalPage';
import { GlobalFooterBar } from './components/GlobalFooterBar';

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
                  <div className="flex h-screen flex-col overflow-hidden bg-[#F3EFE6] dark:bg-[#161513]">
                    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                      <Routes>
                        {/* Standalone editorial documentation & legal pages */}
                        <Route path="/docs" element={<DocsWorkspace />} />
                        <Route path="/privacy" element={<LegalPage mode="privacy" />} />
                        <Route path="/terms" element={<LegalPage mode="terms" />} />

                        <Route
                          path="*"
                          element={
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
                          }
                        />
                      </Routes>
                    </div>
                    <GlobalFooterBar />
                  </div>
                </MarketDataProvider>
              </ChatSessionProvider>
            </WorkspaceProvider>
          </BrowserRouter>
        </BalanceProvider>
      </FoldexcWalletProvider>
    </ThemeProvider>
  );
}
