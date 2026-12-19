import { getHeaders } from '~system/SignedFetch'
import { getRealm, serviceUrl } from '@dcl/asset-packs/dist/admin-toolkit-ui/fetch-utils'
import { room } from './messages'

// The client half of the admin-list handshake (server/admins.ts explains why it exists). Client-only.
//
// Signs a GET of comms-gatekeeper's /scene-admin, the request the Admin Toolkit makes to load its
// admin list, and hands the headers to the server, which makes the call itself. Every client offers
// once at load and again whenever the server asks; the server takes the first offer it needs and
// ignores the rest. Any player's signature will do: the list comes back from comms-gatekeeper, not
// from this client.

// A server that keeps asking (or a modified client relaying the ask) gets at most one offer per gap.
const MIN_OFFER_GAP_MS = 10_000

let offering = false
let lastOfferAt = 0

export function setupAdminListOffers() {
  room.onMessage('adminHeadersWanted', () => void offerAdminHeaders())
  void offerAdminHeaders()
}

async function offerAdminHeaders() {
  const now = Date.now()
  if (offering || now - lastOfferAt < MIN_OFFER_GAP_MS) return
  offering = true
  lastOfferAt = now
  try {
    const realm = await getRealm()
    // Preview has no comms-gatekeeper, and the server counts everyone as an admin there.
    if (realm === undefined || realm.isPreview) return
    const url = serviceUrl('comms-gatekeeper', '/scene-admin', realm)
    const { headers } = await getHeaders({ url, init: { method: 'GET', headers: {} } })
    void room.send('adminHeaders', { url, authHeaders: JSON.stringify(headers) })
  } catch (e) {
    console.log(`[CLIENT] could not sign the admin list request: ${e}`)
  } finally {
    offering = false
  }
}
