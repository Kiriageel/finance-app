// Conti → Cointestato: quote, partner e divisione del mutuo
import ContoCointestatoSezione from '../ContoCointestatoSezione';

export function VistaCointestato({
  categorie, cointestati, conti, nascondiDati, notify, onCambiaCointestati, onPatch, transazioni
}) {
  return (
    <>
    <ContoCointestatoSezione
      conti={conti}
      transazioni={transazioni}
      categorie={categorie}
      cointestati={cointestati}
      onCambiaCointestati={onCambiaCointestati}
      nascondiDati={nascondiDati}
      onPatch={onPatch}
      notify={notify}
    />
    </>
  );
}
