import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { useDocumentTitle } from './hooks/useDocumentTitle';
import { isAppSubdomain, isDocsSubdomain } from './utils/domains';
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
import LandingPage from './pages/LandingPage';
import { GlobalFooterBar } from './components/GlobalFooterBar';
import ComparePage from './pages/ComparePage';
import LeaderboardPage from './pages/LeaderboardPage';
import SkillsPage from './pages/SkillsPage';
import GatewayPage from './pages/GatewayPage';
import SdkPage from './pages/SdkPage';
import { PerpsProtocolPage } from './pages/PerpsProtocolPage';
import { DexRoutingPage } from './pages/DexRoutingPage';
import { PythOraclesPage } from './pages/PythOraclesPage';

function RouteTitleSync() {
  const { pathname } = useLocation();
  const isDocsHost = isDocsSubdomain();
  const isAppHost = isAppSubdomain();
  const title = (() => {
    if (isDocsHost) return 'Docs · FOLDEXC';
    if (pathname === '/') return isAppHost ? 'AI Chat · FOLDEXC' : 'FOLDEXC · Solana MCP Router & Super-App';
    if (pathname === '/app' || pathname === '/chat') return 'AI Chat · FOLDEXC';
    if (pathname === '/news') return '24/7 Newswire · FOLDEXC';
    if (pathname === '/markets') return 'Markets · FOLDEXC';
    if (pathname === '/explore') return 'Explore Solana DEX · FOLDEXC';
    if (pathname === '/trade') return 'Trade · FOLDEXC';
    if (pathname === '/predictions') return 'Prediction Markets · FOLDEXC';
    if (pathname === '/compare') return 'Compare Solana Tools · FOLDEXC';
    if (pathname === '/leaderboard') return 'Leaderboard · FOLDEXC';
    if (pathname === '/skills' || pathname === '/agent-skills') return 'Agent Skills · FOLDEXC';
    if (pathname === '/gateway' || pathname === '/x402-gateway') return 'x402 MCP Gateway · FOLDEXC';
    if (pathname === '/sdk' || pathname === '/mcp-sdk') return 'MCP SDK · FOLDEXC';
    if (pathname === '/perps' || pathname === '/solana-perps') return 'Solana Perps · FOLDEXC';
    if (pathname === '/routing' || pathname === '/dex-routing') return 'DEX Routing · FOLDEXC';
    if (pathname === '/oracles' || pathname === '/pyth-oracles') return 'Pyth Oracles · FOLDEXC';
    if (pathname === '/docs') return 'Docs · FOLDEXC';
    if (pathname === '/privacy') return 'Privacy Policy · FOLDEXC';
    if (pathname === '/terms') return 'Terms of Use · FOLDEXC';
    return '';
  })();
  useDocumentTitle(title);
  return null;
}

export default function App() {
  const isDocsHost = isDocsSubdomain();
  const isAppHost = isAppSubdomain();

  return (
    <ThemeProvider>
      <FoldexcWalletProvider>
        <BalanceProvider>
          <BrowserRouter>
            <RouteTitleSync />
            <WorkspaceProvider>
              {/* One AI session shared by the Chat workspace and the
                  floating command bar, and one market snapshot shared by
                  the ticker, watchlist and right rail. */}
              <ChatSessionProvider>
                <MarketDataProvider>
                  <Routes>
                    {/* Host-based routing for docs.foldexc.xyz */}
                    {isDocsHost ? (
                      <Route
                        path="*"
                        element={
                          <div className="flex h-screen flex-col overflow-hidden bg-[#F3EFE6] dark:bg-[#161513]">
                            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                              <DocsWorkspace />
                            </div>
                            <GlobalFooterBar />
                          </div>
                        }
                      />
                    ) : null}

                    {/* Standalone 1:1 Landing Page at / on marketing host; App workspace at / on app.foldexc.xyz; Docs at / on docs.foldexc.xyz */}
                    <Route
                      path="/"
                      element={
                        isDocsHost ? (
                          <div className="flex h-screen flex-col overflow-hidden bg-[#F3EFE6] dark:bg-[#161513]">
                            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                              <DocsWorkspace />
                            </div>
                            <GlobalFooterBar />
                          </div>
                        ) : isAppHost ? (
                          <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#F3EFE6] dark:bg-[#161513]">
                            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                              <AppShell>
                                <WorkspaceStage />
                              </AppShell>
                            </div>
                            <GlobalFooterBar />
                          </div>
                        ) : (
                          <LandingPage />
                        )
                      }
                    />

                    {/* Standalone Warm Paper feature & comparison pages */}
                    <Route path="/compare" element={<ComparePage />} />
                    <Route path="/compare/:slug" element={<ComparePage />} />
                    <Route path="/leaderboard" element={<LeaderboardPage />} />
                    <Route path="/skills" element={<SkillsPage />} />
                    <Route path="/agent-skills" element={<SkillsPage />} />
                    <Route path="/gateway" element={<GatewayPage />} />
                    <Route path="/x402-gateway" element={<GatewayPage />} />
                    <Route path="/sdk" element={<SdkPage />} />
                    <Route path="/mcp-sdk" element={<SdkPage />} />
                    <Route path="/perps" element={<PerpsProtocolPage />} />
                    <Route path="/solana-perps" element={<PerpsProtocolPage />} />
                    <Route path="/routing" element={<DexRoutingPage />} />
                    <Route path="/dex-routing" element={<DexRoutingPage />} />
                    <Route path="/oracles" element={<PythOraclesPage />} />
                    <Route path="/pyth-oracles" element={<PythOraclesPage />} />

                    <Route
                      path="*"
                      element={
                        <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#F3EFE6] dark:bg-[#161513]">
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
                                      {/* The five workspace surfaces — single or split pane */}
                                      <Route path="/app" element={<WorkspaceStage />} />
                                      <Route path="/chat" element={<WorkspaceStage />} />
                                      <Route path="/news" element={<WorkspaceStage />} />
                                      <Route path="/markets" element={<WorkspaceStage />} />
                                      <Route path="/explore" element={<WorkspaceStage />} />
                                      <Route path="/trade" element={<WorkspaceStage />} />
                                      <Route path="/predictions" element={<WorkspaceStage />} />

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
                      }
                    />
                  </Routes>
                </MarketDataProvider>
              </ChatSessionProvider>
            </WorkspaceProvider>
          </BrowserRouter>
        </BalanceProvider>
      </FoldexcWalletProvider>
    </ThemeProvider>
  );
}
