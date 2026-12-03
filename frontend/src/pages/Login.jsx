import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Link, useNavigate } from "react-router";
import PulsanteTema from "@/components/PulsanteTema";

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errore, setErrore] = useState("");
  const [caricamento, setCaricamento] = useState(false);
  const navigate = useNavigate();

  async function gestioneInvio(e) {
    e.preventDefault();
    setErrore("");
    setCaricamento(true);

    try {
      const response = await fetch("/api/utenti/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const dati = await response.json();

      if (!response.ok) {
        setErrore(dati.errore);
      } else {
        localStorage.setItem("token", dati.token);
        navigate("/home");
      }
    } catch {
      setErrore("Server non raggiungibile");
    } finally {
      setCaricamento(false);
    }
  }

  return (
    <div className="flex items-center min-h-dvh justify-center p-4">
      <div className="fixed top-4 right-4">
        <PulsanteTema />
      </div>
      <Card className="w-full max-w-sm">
        <CardHeader className="flex justify-center">
          <CardTitle>Accedi</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={gestioneInvio} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="email">Email</Label>
              <Input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                id="email"
                type="email"
                required
              ></Input>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">Password</Label>
              <Input
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                id="password"
                type="password"
                required
              ></Input>
            </div>
            {errore && <p className="text-sm text-destructive">{errore}</p>}
            <Button type="submit" disabled={caricamento}>
              Login
            </Button>
            <Link to="/registrazione" className="hover:underline">
              Non hai un account? Registrati
            </Link>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
export default Login;
