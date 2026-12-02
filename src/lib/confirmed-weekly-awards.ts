import type { ConfirmedWeeklyAward } from './play-weekly-award'

// Winner and €50 Amazon prize confirmed by Gustavo for publication.
// Mexico's rain-delayed finals are included through their last settlement.
export const CONFIRMED_WEEKLY_AWARDS: ConfirmedWeeklyAward[] = [
  {
    "id": "mexico-major-2026-first-week",
    "status": "confirmed",
    "weekStart": "2026-11-23",
    "closedAt": "2026-12-01T05:26:01.128Z",
    "winnerUserId": "67f8d80f-6e6f-4e27-a203-2465e117cd7a",
    "firstChampion": true,
    "prize": {
      "en": "€50 Amazon voucher",
      "pt": "Vale Amazon de 50 €",
      "es": "Vale de Amazon de 50 €",
      "fr": "Bon Amazon de 50 €",
      "it": "Buono Amazon da 50 €"
    },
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
    "artwork": "/play/celebrations/eric-amazon-50-v1.png"
  }
]
