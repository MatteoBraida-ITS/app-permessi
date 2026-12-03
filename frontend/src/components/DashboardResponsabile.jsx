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
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router";
import { Card, CardContent } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import RiepilogoRichieste from "./RiepilogoRichieste";

function DashboardResponsabile() {
  const [richieste, setRichieste] = useState([]);
  const [tutteRichieste, setTutteRichieste] = useState([]);
  const [errore, setErrore] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    async function caricaRichieste() {
      try {
        const response = await fetchConToken("/api/richieste/da-approvare");

        const dati = await response.json();

        if (response.ok) {
          setRichieste(dati);
        } else {
          setErrore(dati.errore);
        }
      } catch {
        setErrore("Server non raggiungibile");
      }
    }
    caricaRichieste();

    async function caricaTutteRichieste() {
      try {
        const response = await fetchConToken("/api/richieste");

        const dati = await response.json();

        if (response.ok) {
          setTutteRichieste(dati);
        } else {
          setErrore(dati.errore);
        }
      } catch {
        setErrore("Server non raggiungibile");
      }
    }
    caricaTutteRichieste();
  }, []);

  if (errore) {
    return <p className="text-sm text-destructive">{errore}</p>;
  }

  async function valutazioneRichiesta(id, azione) {
    try {
      const response = await fetchConToken(`/api/richieste/${id}/${azione}`, {
        method: "PUT",
      });

      const dati = await response.json();

      if (response.ok) {
        setRichieste(richieste.filter((r) => r.richiesta_id !== id));
        const nuovoStato = azione === "approva" ? "Approvato" : "Rifiutato";
        setTutteRichieste(
          tutteRichieste.map((r) =>
            r.richiesta_id === id ? { ...r, stato: nuovoStato } : r,
          ),
        );
      } else {
        setErrore(dati.errore);
      }
    } catch {
      setErrore("Server non raggiungibile");
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-semibold">Richieste da approvare</h2>
        <Button onClick={() => navigate("/richieste/nuova")}>
          Nuova richiesta
        </Button>
      </div>
      <RiepilogoRichieste richieste={tutteRichieste} />
      {richieste.length === 0 ? (
        <Card>
          <CardContent>
            <p className="text-center text-muted-foreground py-8">
              Nessuna richiesta da approvare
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
                  <TableHead>Richiesta il</TableHead>
                  <TableHead>Dal</TableHead>
                  <TableHead>Al</TableHead>
                  <TableHead>Categoria</TableHead>
                  <TableHead>Motivazione</TableHead>
                  <TableHead>Azioni</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {richieste.map((r) => (
                  <TableRow key={r.richiesta_id}>
                    <TableCell>{r.richiedente}</TableCell>
                    <TableCell>
                      {new Date(r.data_richiesta).toLocaleDateString("it-IT")}
                    </TableCell>
                    <TableCell>{r.data_inizio}</TableCell>
                    <TableCell>{r.data_fine}</TableCell>
                    <TableCell>{r.categoria}</TableCell>
                    <TableCell>{r.motivazione}</TableCell>
                    <TableCell>
                      <div className="flex items-center justify-between gap-4">
                        <Button
                          className="bg-green-600 text-white hover:bg-green-700"
                          size="xs"
                          onClick={() =>
                            valutazioneRichiesta(r.richiesta_id, "approva")
                          }
                        >
                          Approva
                        </Button>

                        <AlertDialog>
                          <AlertDialogTrigger
                            render={<Button variant="destructive" size="xs" />}
                          >
                            Rifiuta
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>
                                Sei sicuro di voler rifiutare questa richiesta?
                              </AlertDialogTitle>
                              <AlertDialogDescription>
                                La richiesta verrà rifiutata e il dipendente non
                                potrà più modificarla.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Annulla</AlertDialogCancel>
                              <AlertDialogAction
                                variant="destructive"
                                onClick={() =>
                                  valutazioneRichiesta(
                                    r.richiesta_id,
                                    "rifiuta",
                                  )
                                }
                              >
                                Conferma
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </TableCell>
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
export default DashboardResponsabile;
