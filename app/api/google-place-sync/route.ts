import { NextResponse } from 'next/server'

type GooglePlace = {
  id?: string
  displayName?: {
    text?: string
    languageCode?: string
  }
  formattedAddress?: string
  rating?: number
  userRatingCount?: number
}

export async function POST(request: Request) {
  try {
    const apiKey = process.env.GOOGLE_PLACES_API_KEY

    if (!apiKey) {
      return NextResponse.json(
        {
          error: 'Clé GOOGLE_PLACES_API_KEY manquante dans .env.local.',
        },
        { status: 500 }
      )
    }

    const body = await request.json().catch(() => null)

    const name = String(body?.name || '').trim()

    if (!name) {
      return NextResponse.json(
        {
          error: 'Nom d’établissement manquant.',
        },
        { status: 400 }
      )
    }

    const googleResponse = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask':
          'places.id,places.displayName,places.formattedAddress,places.rating,places.userRatingCount',
      },
      body: JSON.stringify({
        textQuery: name,
        languageCode: 'fr',
        regionCode: 'FR',
        maxResultCount: 1,
      }),
    })

    const googleText = await googleResponse.text()

    let googleJson: any = null

    try {
      googleJson = googleText ? JSON.parse(googleText) : null
    } catch {
      return NextResponse.json(
        {
          error: 'Réponse Google illisible.',
          details: googleText,
        },
        { status: 500 }
      )
    }

    if (!googleResponse.ok) {
      return NextResponse.json(
        {
          error: 'Erreur Google Places.',
          details: googleJson,
        },
        { status: 500 }
      )
    }

    const place = googleJson?.places?.[0] as GooglePlace | undefined

    if (!place) {
      return NextResponse.json(
        {
          error:
            'Aucun établissement trouvé sur Google. Essaie de préciser le nom avec la ville, par exemple : "L’arrêt Gourmand Paris".',
        },
        { status: 404 }
      )
    }

    return NextResponse.json({
      ok: true,
      place: {
        id: place.id || null,
        name: place.displayName?.text || null,
        address: place.formattedAddress || null,
        rating: typeof place.rating === 'number' ? place.rating : null,
        reviews: typeof place.userRatingCount === 'number' ? place.userRatingCount : null,
      },
    })
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Erreur inconnue pendant la synchronisation Google.',
      },
      { status: 500 }
    )
  }
}