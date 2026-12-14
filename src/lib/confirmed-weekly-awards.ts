import type { ConfirmedWeeklyAward } from './play-weekly-award'

const amazonVoucher = {
  "en": "€50 Amazon voucher",
  "pt": "Vale Amazon de 50 €",
  "es": "Vale de Amazon de 50 €",
  "fr": "Bon Amazon de 50 €",
  "it": "Buono Amazon da 50 €"
}
// Both champions use the face-06 avatar shown on this voucher illustration.
const voucherArtwork = '/play/celebrations/eric-amazon-50-v1.png'

export const CONFIRMED_WEEKLY_AWARDS: ConfirmedWeeklyAward[] = [
  {
    "id": "mexico-major-2026-first-week",
    "status": "confirmed",
    "weekStart": "2026-11-23",
    // Include the last settlement of the rain-delayed Mexico finals.
    "closedAt": "2026-12-01T05:26:01.128Z",
    "winnerUserId": "67f8d80f-6e6f-4e27-a203-2465e117cd7a",
    "firstChampion": true,
    "prize": amazonVoucher,
    "winningReason": {
      "en": "Won with +7,189 Guacas. This week included the rain-delayed Mexico finals.",
      "pt": "Venceu com +7.189 Guacas. Esta semana incluiu as finais do México adiadas pela chuva.",
      "es": "Ganó con +7.189 Guacas. Esta semana incluyó las finales de México aplazadas por la lluvia.",
      "fr": "Victoire avec +7 189 Guacas, en incluant les finales du Mexique reportées à cause de la pluie.",
      "it": "Vittoria con +7.189 Guacas, incluse le finali del Messico rinviate per la pioggia."
    },
    "nextEvent": {
      "en": "Next up: Premier Finals",
      "pt": "A seguir: Premier Finals",
      "es": "Lo próximo: Premier Finals",
      "fr": "À suivre : Premier Finals",
      "it": "Prossima tappa: Premier Finals"
    },
    "artwork": voucherArtwork
  },
  {
    "id": "premier-finals-2026",
    "status": "confirmed",
    "weekStart": "2026-12-07",
    "winnerUserId": "e315a9bc-a14a-4a57-a84c-d551e28a37fe",
    "firstChampion": false,
    "prize": amazonVoucher,
    "winningReason": {
      "en": "Won the Premier Padel Finals week with +3,829 Guacas.",
      "pt": "Venceu a semana do Premier Padel Finals com +3.829 Guacas.",
      "es": "Ganó la semana de las Premier Padel Finals con +3.829 Guacas.",
      "fr": "Victoire lors de la semaine des Premier Padel Finals avec +3 829 Guacas.",
      "it": "Ha vinto la settimana delle Premier Padel Finals con +3.829 Guacas."
    },
    "artwork": voucherArtwork
  }
]
