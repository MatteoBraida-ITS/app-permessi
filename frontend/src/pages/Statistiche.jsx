import { fetchConToken } from "@/lib/fetchConToken";
import { useState, useEffect } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SelectContent,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { useOutletContext } from "react-router";

function Statistiche() {
  const utente = useOutletContext();
  const [statistiche, setStatistiche] = useState([]);
  const [mese, setMese] = useState("");
  const [dipendente, setDipendente] = useState(null);
  const [dipendenti, setDipendenti] = useState([]);
  const [errore, setErrore] = useState("");

  useEffect(() => {
    if (utente.ruolo !== "Responsabile") return;
    async function caricaDipendenti() {
      try {
        const response = await fetchConToken("/api/statistiche");

        const dati = await response.json();

        if (response.ok) {
          const elenco = [];
          for (const s of dati) {
            if (!elenco.some((d) => d.value === s.utente_id)) {
              elenco.push({ value: s.utente_id, label: s.richiedente });
            }
          }
          setDipendenti(elenco);
        } else {
          setErrore(dati.errore);
        }
      } catch {
        setErrore("Server non raggiungibile");
      }
    }
    caricaDipendenti();
  }, [utente]);

  useEffect(() => {
    if (utente.ruolo !== "Responsabile") return;
    const parametri = new URLSearchParams();
    if (mese) parametri.append("mese", mese);
    if (dipendente) parametri.append("utente_id", dipendente);
    async function caricaStatistiche() {
      try {
        const response = await fetchConToken(`/api/statistiche?${parametri}`);

        const dati = await response.json();

        if (response.ok) {
          setStatistiche(dati);
        } else {
          setErrore(dati.errore);
        }
      } catch {
        setErrore("Server non raggiungibile");
      }
    }
    caricaStatistiche();
  }, [mese, dipendente, utente]);

  if (utente.ruolo !== "Responsabile") {
    return (
      <p className="text-muted-foreground">Pagina riservata ai responsabili</p>
    );
  }

  if (errore) {
    return <p className="text-sm text-destructive">{errore}</p>;
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-semibold">Statistiche delle richieste</h2>
      </div>
      <div className="flex flex-wrap gap-4 mb-4">
        <Input
          className="w-48"
          type="month"
          value={mese}
          onChange={(e) => setMese(e.target.value)}
        />
        <Select
          items={dipendenti}
          value={dipendente}
          onValueChange={setDipendente}
        >
          <SelectTrigger className="w-56">
            <SelectValue placeholder="Tutti i dipendenti"></SelectValue>
          </SelectTrigger>
          <SelectContent>
            {dipendenti.map((d) => {
              return (
                <SelectItem key={d.value} value={d.value}>
                  {d.label}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          onClick={() => {
            setMese("");
            setDipendente(null);
          }}
        >
          Azzera filtri
        </Button>
      </div>
      {statistiche.length === 0 ? (
        <Card>
          <CardContent>
            <p className="text-center text-muted-foreground py-8">
              Nessun dato per i filtri scelti
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Richiedente</TableHead>
                  <TableHead>Mese</TableHead>
                  <TableHead>Giorni</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {statistiche.map((s) => (
                  <TableRow key={`${s.utente_id}-${s.mese}`}>
                    <TableCell>{s.richiedente}</TableCell>
                    <TableCell>
                      {s.mese.split("-").reverse().join("/")}
                    </TableCell>
                    <TableCell>{s.giorni}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
export default Statistiche;
