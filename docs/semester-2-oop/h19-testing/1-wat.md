# Wat is Unit Testing

Een unit test is een stuk code (meestal een methode), die een ander stuk code aanroept en de juistheid van bepaalde veronderstellingen daarna controleert. Als de aannames verkeerd blijken te zijn is de unit test mislukt. Een unit test zal zich richten op een specifiek stukje code en zoveel mogelijk afhankelijkheden buiten beschouwing laten. Zo zal je in een unit test bijvoorbeeld niet afhankelijk willen zijn van een extern systeem, een database, een netwerkverbinding, bestanden op een schijf, enz. Als je deze afhankelijkheden ook wil testen spreken we over een integration test.

**Unit Testing** is:

* testen van je code op het laagste niveau (bijvoorbeeld een methode)
* testen van de kleinst testbare delen van de applicatie
* een "unit" kan zijn:
  * een methode (functie)
  * een klasse, of een deel van een klasse

Naast unit testing bestaan er nog andere soorten tests:

| Soort | Wat test je? |
|---|---|
| **Unit testing** | één methode of klasse apart |
| **Integration testing** | een aantal klassen **samen** |
| **System testing** | de **volledige** applicatie |
| **Acceptance testing** | of het systeem geschikt is om te worden gebruikt door de **gebruikers** |

In deze cursus schrijven we enkel **unit tests**.

![](/img/img-3251.png)