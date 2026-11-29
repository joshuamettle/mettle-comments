import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { MettleComments } from "./mettle-comments";
import { DemoPage } from "./DemoPage.jsx";
import "./demo.css";

function App() {
  // Demo of saving UI state with comments: which drawer is open.
  const [drawer, setDrawer] = useState(null);
  return (
    <>
      <DemoPage drawer={drawer} setDrawer={setDrawer} />
      <MettleComments
        supabaseUrl={import.meta.env.VITE_SUPABASE_URL}
        supabaseKey={import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}
        project="mettle-comments"
        getState={() => (drawer ? { drawer } : undefined)}
        restoreState={(state) => setDrawer(state?.drawer ?? null)}
      />
    </>
  );
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
