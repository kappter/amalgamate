import { Route, Router, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { Toaster } from "./components/ui/sonner";
import { TooltipProvider } from "./components/ui/tooltip";
import { AmalgamatorProvider } from "./contexts/AmalgamatorContext";
import { AuthUniverseProvider } from "./contexts/AuthUniverseContext";
import { MotionProvider } from "./contexts/MotionContext";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";
import NotFound from "./pages/NotFound";

// Strip trailing slash from Vite BASE_URL so wouter resolves "/amalgamate/" -> base="/amalgamate"
const routerBase =
  import.meta.env.BASE_URL && import.meta.env.BASE_URL !== "/"
    ? import.meta.env.BASE_URL.replace(/\/+$/, "")
    : "";

function AppRoutes() {
  return (
    <Router base={routerBase}>
      <Switch>
        <Route path="/" component={Home} />
        <Route component={NotFound} />
      </Switch>
    </Router>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark">
        <MotionProvider>
          <AuthUniverseProvider>
            <AmalgamatorProvider>
              <TooltipProvider>
                <Toaster theme="dark" position="bottom-right" />
                <AppRoutes />
              </TooltipProvider>
            </AmalgamatorProvider>
          </AuthUniverseProvider>
        </MotionProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
