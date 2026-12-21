import { lazy, Suspense, useEffect, useState } from "react";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { GameScreen } from "./features/game/GameScreen";
import { HomeScreen } from "./features/home/HomeScreen";
import { InstallScreen } from "./features/install/InstallScreen";
import { RoomScreen } from "./features/room/RoomScreen";
import { JoinRequestPrompt, OpenTablesScreen } from "./features/tables/OpenTablesScreen";
import { t } from "./i18n/pt-BR";
import { useEnsurePlayer } from "./lib/useEnsurePlayer";

const TablePreview = import.meta.env.DEV ? lazy(() => import("./features/dev/TablePreview")) : null;

const router = createBrowserRouter([
  { path: "/", element: <HomeScreen /> },
  { path: "/sala/:code", element: <RoomScreen /> },
  { path: "/jogo/:gameId", element: <GameScreen /> },
  { path: "/instalar", element: <InstallScreen /> },
  { path: "/mesas", element: <OpenTablesScreen /> },
  ...(TablePreview
    ? [
        {
          path: "/dev/mesa",
          element: (
            <Suspense>
              <TablePreview />
            </Suspense>
          ),
        },
      ]
    : []),
  { path: "*", element: <HomeScreen /> },
]);

function OfflineBanner() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  if (online) return null;
  return (
    <p
      role="alert"
      className="fixed inset-x-0 top-0 z-50 bg-them-strong px-4 pt-[max(8px,env(safe-area-inset-top))] pb-2 text-center text-[17px] font-semibold"
    >
      {t.offline}
    </p>
  );
}

/** Re-registers a device whose saved name the server doesn't know (see useEnsurePlayer). */
function EnsurePlayer() {
  useEnsurePlayer();
  return null;
}

export function App() {
  return (
    <>
      <EnsurePlayer />
      <JoinRequestPrompt />
      <OfflineBanner />
      <RouterProvider router={router} />
    </>
  );
}
