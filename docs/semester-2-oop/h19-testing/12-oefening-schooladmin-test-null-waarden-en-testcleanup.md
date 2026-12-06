---
hide_table_of_contents: true
---

# Oefening SchoolAdmin test null-waarden en TestCleanup

Bij de SchoolAdmin-opdracht H7\_2 hebben we ervoor gezorgd dat je geen `CourseRegistration` kan aanmaken zonder een student en/of cursus. Als dit gebeurt, dan wordt er een `ArgumentException` geworpen.\
Om dat te testen, hebben we bij `AddCourseRegistration` een optie 0 (=null) toegevoegd bij de keuze van een student en de keuze van een cursus.

Met unit testing kunnen we dit nu beter testen. Hiervoor maak je een testproject **`TestSchoolAdmin`**:

1. Rechtsklik op de **solution** van SchoolAdmin > Add > New Project > **MSTest Test Project**, naam `TestSchoolAdmin`.
2. Voeg een **Project Reference** naar `SchoolAdmin` toe.
3. Maak de klassen die je test **`public`** (`Student`, `Course`, `CourseRegistration`, `Person`, ... en ook je eigen exceptions). Weet je nog [waarom](./5-voorbeeld-sum.md)?
4. Zet `using SchoolAdmin;` bovenaan je testklasse.

Maak daarin de klasse **`TestEmptyValues`**. 

Voorzie deze van een `TestInitialize`. Maak hierin een student-object en een course-object naar keuze.

Maak 2 testmethoden:

* **`TestNullValueCourse`**: test hier het maken van een `CourseRegistration` met als `Course` de null waarde.
* **`TestNullValueStudent`**: test hier het maken van een `CourseRegistration` met als `Student` de null waarde.

#### \[TestCleanup] attribuut

Als je deze testen apart test, werken ze perfect. Maar als je ze allebei samen test, dan krijg je een foutmelding:

`Message:  Initialization method TestSchoolAdmin.TestEmptyValues.ArrangeTests threw exception. SchoolAdmin.DuplicateDataException: Nieuwe cursus heeft dezelfde titel als een bestaande cursus`

We hebben inderdaad in SchoolAdmin ingesteld dat er geen 2 cursussen kunnen zijn met dezelfde titel. Dan wordt er een `DuplicateDataException` geworpen. Deze foutmelding krijgen we omdat de code van TestInitialize vóór elke test uitgevoerd wordt. Hierdoor maken we telkens opnieuw een cursus met dezelfde titel. En omdat de lijst met alle cursussen **`static`** is, onthoudt hij de cursussen van alle vorige tests.

Door een `[TestCleanup]` toe te voegen kunnen we de titel van de cursus terug leegmaken. Deze code wordt uitgevoerd **ná elke test**: het is de tegenhanger van `[TestInitialize]`.

| Attribuut | Wanneer? | Waarvoor? |
|---|---|---|
| `[TestInitialize]` | vóór elke test | objecten klaarzetten (Arrange) |
| `[TestCleanup]` | na elke test | opruimen, zodat de volgende test met een propere lei begint |

<details>
<summary>💡 Hint: zo ziet de opbouw eruit</summary>

```csharp
[TestClass]
public class TestEmptyValues
{
    private Student student;
    private Course course;

    [TestInitialize]
    public void ArrangeTests()
    {
        student = new Student("Primus", new DateTime(2000, 4, 1));
        course = new Course("Testing");
    }

    [TestCleanup]
    public void CleanupTests()
    {
        course.Title = "";   
    }

    [TestMethod]
    public void TestNullValueCourse()
    {
        Assert.Throws<ArgumentException>(() => new CourseRegistration(student, null, null));
    }
}
```

Heeft jouw SchoolAdmin andere constructors? Pas de aanroepen dan aan aan je eigen code.
</details>