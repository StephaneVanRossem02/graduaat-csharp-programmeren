---
hide_table_of_contents: true
---

# Oefening geslaagd of niet (bugjacht)

Een test vindt enkel een fout als je de **juiste testwaarden** kiest. In deze oefening zit er bewust een fout in de code. Jij moet ze vinden met een test.

#### Goede testwaarden kiezen

Test niet enkel een "gewone" waarde. De meeste fouten zitten op de **grens**, daar waar het resultaat omslaat:

| Soort waarde | Voorbeeld (geslaagd vanaf 10 op 20) |
|---|---|
| een gewone waarde aan elke kant | 5 en 15 |
| **de grens** zelf | 10 |
| **net naast** de grens | 9 |
| de uitersten | 0 en 20 |

#### Opdracht

Een student is **geslaagd** vanaf **10 op 20**.

1. Voeg aan de klasse `Calculator` deze methode toe, **precies zoals ze hier staat**. Er zit een fout in. Verbeter ze nog niet!

```csharp
// score op 20
public bool IsPassed(int score)
{
    return score > 10;
}
```

2. Schrijf twee tests met **gewone** waarden:
   * **`IsPassedTest15`**: 15 op 20 is geslaagd.
   * **`IsPassedTest5`**: 5 op 20 is niet geslaagd.

   Voer ze uit. Wat merk je?

3. Schrijf nu tests op de **grens**: **`IsPassedTest10`** (10 op 20 is geslaagd) en **`IsPassedTest9`** (9 op 20 is niet geslaagd). Welke test wordt rood?
4. Verbeter de fout in `IsPassed`. Voer **alle** tests opnieuw uit: alles moet groen zijn.

**Extra:** test ook de uitersten 0 en 20. Of zet alle tests samen in één `DataTestMethod` met `DataRow`s (zie [TestInitialize en DataRows](./8-testinitialize-en-datarows.md)).
