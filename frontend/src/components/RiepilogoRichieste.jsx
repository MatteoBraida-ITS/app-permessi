import { Card, CardContent } from "@/components/ui/card";

function RiepilogoRichieste({ richieste }) {
  const inAttesa = richieste.filter((r) => r.stato === "In attesa").length;
  const approvate = richieste.filter((r) => r.stato === "Approvato").length;
  const rifiutate = richieste.filter((r) => r.stato === "Rifiutato").length;

  return (
    <div>
      <Card className="mb-4">
        <CardContent className="grid grid-cols-3 divide-x text-center">
          <div className="flex flex-col">
            <span className="text-2xl font-semibold text-amber-600">
              {inAttesa}
            </span>{" "}
            <span className="text-sm">In attesa</span>
          </div>
          <div className="flex flex-col">
            <span className="text-2xl font-semibold text-green-600">
              {approvate}
            </span>{" "}
            <span className="text-sm">Approvate</span>
          </div>
          <div className="flex flex-col">
            <span className="text-2xl font-semibold text-red-600">
              {rifiutate}
            </span>{" "}
            <span className="text-sm">Rifiutate</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
export default RiepilogoRichieste;
