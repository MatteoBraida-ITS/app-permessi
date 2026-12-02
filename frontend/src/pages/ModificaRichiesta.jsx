import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { fetchConToken } from "@/lib/fetchConToken";
import { CircleCheckBig } from "lucide-react";
import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

function ModificaRichiesta() {
  const { id } = useParams();
  const [dataInizio, setDataInizio] = useState("");
  const [dataFine, setDataFine] = useState("");
  const [motivazione, setMotivazione] = useState("");
  const [categoria, setCategoria] = useState(null);
  const [categorie, setCategorie] = useState([]);
  const [stato, setStato] = useState("");
  const [errore, setErrore] = useState("");
  const [caricamento, setCaricamento] = useState(false);
  const [successo, setSuccesso] = useState(false);
  const navigate = useNavigate();

  async function gestioneInvio(e) {
    e.preventDefault();
    setErrore("");
    setCaricamento(true);

    try {
      const response = await fetchConToken(`/api/richieste/${id}`, {
        method: "PUT",
        body: JSON.stringify({
          data_inizio: dataInizio,
          data_fine: dataFine,
          categoria_id: Number(categoria),
          motivazione,
        }),
      });

      const dati = await response.json();

      if (!response.ok) {
        setErrore(dati.errore);
      } else {
        setSuccesso(true);
      }
    } catch {
      setErrore("Server non raggiungibile");
    } finally {
      setCaricamento(false);
    }
  }

  useEffect(() => {
    async function caricaCategorie() {
      try {
        const response = await fetchConToken("/api/categorie");

        const dati = await response.json();

        if (response.ok) {
          setCategorie(dati);
        } else {
          setErrore(dati.errore);
        }
      } catch {
        setErrore("Server non raggiungibile");
      }
    }
    caricaCategorie();

    async function caricaDatiRichiesta() {
      try {
        const response = await fetchConToken(`/api/richieste/${id}`);

        const dati = await response.json();

        if (response.ok) {
          setDataInizio(dati.data_inizio);
          setDataFine(dati.data_fine);
          setCategoria(dati.categoria_id);
          setMotivazione(dati.motivazione);
          setStato(dati.stato);
        } else {
          setErrore(dati.errore);
        }
      } catch {
        setErrore("Server non raggiungibile");
      }
    }
    caricaDatiRichiesta();
  }, [id]);

  const categorieFormattate = categorie.map((cat) => ({
    value: cat.categoria_id,
    label: cat.descrizione,
  }));

  if (stato && stato !== "In attesa") {
    return (
      <p className="text-sm text-destructive">
        Puoi modificare solo le richieste in attesa
      </p>
    );
  }

  return (
    <div className="flex items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Modifica la richiesta selezionata</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={gestioneInvio} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="dataInizio">Data inizio</Label>
              <Input
                value={dataInizio}
                type="date"
                id="dataInizio"
                onChange={(e) => setDataInizio(e.target.value)}
                required
              ></Input>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="dataFine">Data fine</Label>
              <Input
                value={dataFine}
                type="date"
                id="dataFine"
                onChange={(e) => setDataFine(e.target.value)}
                required
                min={dataInizio}
              ></Input>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="categoria">Categoria</Label>
              <Select
                items={categorieFormattate}
                value={categoria}
                onValueChange={setCategoria}
                required
              >
                <SelectTrigger className="w-full" id="categoria">
                  <SelectValue placeholder="Scegli una categoria"></SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {categorie.map((cat) => {
                    return (
                      <SelectItem
                        key={cat.categoria_id}
                        value={cat.categoria_id}
                      >
                        {cat.descrizione}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="motivazione">Motivazione</Label>
              <Input
                value={motivazione}
                onChange={(e) => setMotivazione(e.target.value)}
                id="motivazione"
                maxLength={500}
                required
              ></Input>
            </div>
            {errore && <p className="text-sm text-destructive">{errore}</p>}
            <Button type="submit" disabled={caricamento}>
              Modifica richiesta
            </Button>
          </form>
        </CardContent>
      </Card>
      <AlertDialog
        open={successo}
        onOpenChange={(aperto) => {
          if (!aperto) navigate("/home");
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400">
              <CircleCheckBig />
            </AlertDialogMedia>
            <AlertDialogTitle>Richiesta modificata!</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => navigate("/home")}>
              Torna alla home
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
export default ModificaRichiesta;
