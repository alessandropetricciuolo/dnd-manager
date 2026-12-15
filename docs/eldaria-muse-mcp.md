# Connettore Eldaria per Muse

**Stato: endpoint in produzione dal 14 dicembre 2026.** Il [deploy da `a8d21a3`](https://vercel.com/alessandropetricciuolos-projects/barberanddragons.com/8htH4gLs66kGEKQqLJ3MZ5HXJEYR) usa la migrazione Supabase `20261214154018`. Prima concessione individuale attiva dal 15 dicembre 2026 con migrazione `20261215064203`. Collaudo iPhone da eseguire. Registro [INT-01, AI-05, SES-04 e LOR-03](FUNZIONALITA.md).

## Configurazione in produzione

| Voce | Valore |
| --- | --- |
| Risorsa MCP e issuer OAuth | `https://barberanddragons.com/mcp/eldaria` |
| Discovery della risorsa | `/.well-known/oauth-protected-resource/mcp/eldaria` |
| Discovery OAuth | `/.well-known/oauth-authorization-server/mcp/eldaria` |
| Registrazione | `POST /mcp/eldaria/register`, client pubblico con autenticazione `none` |
| Callback Muse | `https://agent.meta.ai/api/hatch/oauth/callback` |
| Login e consenso | `/mcp/eldaria/authorize` → login B&D esistente → consenso Muse |
| Scambio | `POST /mcp/eldaria/token`, authorization code monouso con PKCE S256 e refresh token a rotazione |
| Scope | `eldaria:memory`, limitato alla risorsa Eldaria anche quando il client omette `resource` |
| Durata | Code 5 minuti, access token 1 ora, sessione OAuth al massimo 30 giorni |

Meta documenta come creare un Custom Connector. La registrazione dinamica e l’URI del callback qui configurati provengono da osservazioni pubbliche del client Muse. L’evidenza di compatibilità con l’account e la versione iOS del master verrà dal collaudo. [Guida Meta ai connettori Muse](https://www.meta.com/en-gb/help/superintelligence/1687253048996149/) · [Registrazione osservata in Muse](https://mcptower.com/blog/how-muse-calls-mcp-servers) · [Specifiche OAuth MCP](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization)

Se la versione di Muse mostra un campo per il client ID, registrare il client con lo stesso endpoint e usare il `client_id` pubblico restituito. La registrazione accetta il callback della tabella e `token_endpoint_auth_method: "none"`. Il modulo di Muse non richiede un client secret. [Flusso Muse osservato con registrazione manuale](https://github.com/thetangstr/agentdash/issues/674)

La migrazione crea le tabelle senza grant. L’endpoint resta disabilitato finché `ELDARIA_MCP_CLIENT_SIGNING_KEY` non contiene 32 byte esadecimali. Dopo l’approvazione, generare il valore con `openssl rand -hex 32` e inserirlo tra le variabili server di produzione. Next usa le variabili Supabase già gestite sul server. L’app Muse riceve token opachi della sola risorsa Eldaria. I valori memorizzati per codici e token sono hash. Il connettore personale continua a usare `/mcp` o il bridge in `integrations/mcp`.

## Fonti e sintesi

- `search_memory` cerca nelle voci Wiki di Eldaria, nei resoconti delle sessioni concluse e nelle sintesi già salvate. `get_entity` e `get_session_summary` leggono gli originali per ID. Le note private di sessione, i documenti di campagna, le voci Solo Admin e le fonti archiviate restano fuori dalle risposte pertinenti. L’indice semantico rimane disponibile ai flussi esistenti.
- `create_memory_summary` salva la sintesi nella Wiki come bozza riservata ai master. `update_memory_summary` modifica la bozza creata dall’account attivo e richiede la revisione corrente. La normale Wiki resta il punto d’accesso per Alessandro. Nessuno strumento Muse chiude sessioni, cambia visibilità o promuove una bozza. Le nuove sintesi sono ricercabili da Muse dalla Wiki, mentre l’inclusione nell’indice del sito richiede una scelta editoriale.
- Per una sintesi da salvare, Muse dichiara gli ID delle fonti originali. Il server valida tutte le fonti e registra i riferimenti separatamente dal testo. Gli aggiornamenti conservano anche i riferimenti precedenti, così la riclassificazione di una fonte continua a proteggere la sintesi. Se una fonte Wiki diventa Solo Admin, diventano Solo Admin anche le sintesi collegate e i loro eventuali frammenti indicizzati. Se una fonte non è più disponibile, Muse esclude la sintesi dalla lettura e dalla ricerca. La validazione verifica i riferimenti dichiarati. La corrispondenza tra ogni frase e le fonti resta una verifica editoriale.
- Le indicazioni date a Muse distinguono cronaca giocata, canone e bozze. Il Canon Gate esistente resta il riferimento di Alessandro. Muse riceve le indicazioni per il proprio accesso, senza leggere il contesto Admin integrale. Se Alessandro redige una sintesi che contiene informazioni Solo Admin, la salva come Solo Admin tramite gli strumenti già esistenti.

### Concessione e revoca dopo l’approvazione

Il grant può essere concesso senza assegnare una bozza. In quel caso rimangono disponibili la lettura della memoria e il flusso delle sintesi. La modifica diretta di una voce Wiki esistente richiede una bozza assegnata al profilo.

```sql
INSERT INTO public.eldaria_mcp_grants (user_id)
SELECT id
FROM public.profiles
WHERE id = '<UUID_MASTER>'::uuid AND role = 'gm'
RETURNING user_id, draft_id;
```

Per concedere anche la modifica di una riga di una bozza di collaudo, individuare in B&D l’UUID del profilo GM e quello della bozza riservata ai master. Verificare che il contenuto sia una bozza effettiva. Alcune voci già consolidate possono avere lo stato tecnico `draft`. Applicare la migrazione prima di configurare l’endpoint e concedere l’accesso. Con un operatore autorizzato, sostituire i segnaposto nel comando seguente. Il risultato deve contenere esattamente il profilo GM e la bozza approvati.

```sql
INSERT INTO public.eldaria_mcp_grants (user_id, draft_id)
SELECT p.id, w.id
FROM public.profiles p
JOIN public.wiki_entities w ON w.id = '<UUID_BOZZA_DI_COLLAUDO>'::uuid
WHERE p.id = '<UUID_MASTER>'::uuid AND p.role = 'gm'
  AND w.campaign_id = 'd9962add-4d55-42ef-bfd7-96eddfe49969'
  AND w.mcp_status = 'draft' AND w.visibility = 'secret'
  AND NOT w.admin_only AND NOT w.is_campaign_document AND w.archived_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.explorations e WHERE e.entity_id = w.id)
  AND NOT EXISTS (
    SELECT 1 FROM public.entity_permissions ep
    WHERE ep.entity_id = w.id AND ep.campaign_id = w.campaign_id AND ep.entity_type = 'wiki'
  )
RETURNING user_id, draft_id;
```

Per revocare, eliminare il grant del profilo. La migrazione elimina a cascata tutte le sue sessioni OAuth. Un nuovo grant richiede un nuovo consenso.

```sql
DELETE FROM public.eldaria_mcp_grants
WHERE user_id = '<UUID_MASTER>'::uuid
RETURNING user_id;
```

## Verifica nel repository

```sh
npx tsx --test src/lib/mcp-api/__tests__/*.test.ts supabase/tests/*mcp*.test.ts
node --test integrations/mcp/test.mjs
npx tsc --noEmit --incremental false
```

I test del connettore usano richieste modellate sul comportamento pubblicamente osservato di Muse, un’identità simulata e dati sintetici. Il test della migrazione esegue le query reali in PostgreSQL locale tramite PGlite e verifica anche i privilegi di `anon` e `authenticated`.

## Verifica HTTPS in produzione

Il 14 dicembre 2026 il dominio di produzione ha risposto con il challenge `401`, entrambi i documenti di discovery, una registrazione client riuscita e il redirect al login B&D. Verificati anche il rifiuto del callback alternativo, il blocco del consenso da un altro origin e il challenge del connettore Admin. Su Supabase il registro dei grant era vuoto.

## Collaudo su iPhone

1. Prima della concessione, verificare via HTTPS il `401` e la discovery OAuth. Dopo la concessione, chiedere a Muse dall’iPhone di creare il connettore personalizzato con l’URL della risorsa, OAuth e Streamable HTTP. Aprire il login nel browser e autorizzare con l’account B&D del master. Password ed eventuali verifiche si completano nel login B&D.
2. In Muse cercare una voce Eldaria già leggibile dal master. Aprirla via `get_entity` e confrontarla con la pagina B&D. Conservare come evidenza operazione ed esito, senza riportare il contenuto riservato.
3. Se al profilo è stata assegnata una bozza di collaudo, dal sito salvare il testo iniziale e la revisione della sola bozza di collaudo, poi leggerla da Muse. Chiedere di sostituire una riga indicata con un testo concordato. Dal sito ricaricare la Wiki, confrontare il testo con la copia iniziale e accertare che il diff contenga una sola riga. Verificare che la revisione sia salita di uno e che l’audit riporti il profilo GM. Usare esclusivamente la bozza di collaudo per le scritture.
4. Provare letture dirette per UUID di una voce Solo Admin, un documento di campagna e una voce di un’altra campagna. Usare gli ID verificati da Alessandro senza condividere titoli o testo riservati. Verificare che la ricerca di controllo ometta le voci escluse. Cercare anche un resoconto di sessione conclusa e confrontarlo con lo storico B&D. Verificare che Muse esponga soltanto i sette strumenti di lettura e scrittura previsti. Se è stata assegnata una bozza di collaudo, provare una modifica con la revisione precedente e verificare che rimanga identica.
5. Creare da Muse una sintesi di collaudo a partire dalla voce condivisa e dal resoconto. Dal sito verificare testo, visibilità Master, stato bozza e assenza di modifiche al resoconto originale. Per il controllo di accesso tentare di citare una fonte Solo Admin e verificare che la sintesi non venga salvata. Provare la riclassificazione esclusivamente su una fonte sintetica di collaudo.
6. Revocare il grant e ripetere una ricerca dalla stessa connessione Muse. Registrare il rifiuto della chiamata successiva e del rinnovo o nuovo consenso. Verificare che il master acceda ancora normalmente alla Wiki dal sito. Lasciare revocato l’accesso al termine del collaudo finché Alessandro decide di riattivarlo.
