import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sun, Moon } from "lucide-react";

function PulsanteTema() {
  const [scuro, setScuro] = useState(() =>
    document.documentElement.classList.contains("dark"),
  );

  function cambiaTema() {
    const nuovo = !scuro;
    document.documentElement.classList.toggle("dark", nuovo);
    localStorage.setItem("tema", nuovo ? "scuro" : "chiaro");
    setScuro(nuovo);
  }

  return (
    <Button
      variant="outline"
      size="icon"
      aria-label={scuro ? "Passa al tema chiaro" : "Passa al tema scuro"}
      onClick={() => cambiaTema()}
    >
      {scuro ? <Sun /> : <Moon />}
    </Button>
  );
}
export default PulsanteTema;
