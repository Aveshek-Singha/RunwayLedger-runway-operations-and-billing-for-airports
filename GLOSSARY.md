# RunwayLedger

Runway operations and billing for airports: recording each aircraft Movement at an Airport and turning Movements into Invoices under the Airport's Tariff.

## Language

### Airports and operators

**Airport**:
An airport that uses RunwayLedger to run its runway operations and billing; each Airport's data is its own and is never shared with another Airport.
_Avoid_: Tenant, organization, site

**Operator**:
The airline, flight school, charter company or private owner that operates an aircraft and is billed for its **Movements** at one **Airport**. The same company at two **Airports** is two separate **Operators**. Each Operator is billed in one **Billing currency**.
_Avoid_: Airline (one kind of Operator), customer, client, aircraft owner

**Operator portal**:
The part of RunwayLedger where an **Operator**'s own staff see that **Operator**'s **Movements**, **Invoices** and **Credit Notes** at one **Airport**.
_Avoid_: Airline portal, customer portal

**Aircraft type**:
A model of aircraft, such as the A320, with its ICAO code, **MTOW** and seats. Aircraft types are one catalogue shared by every **Airport**, not part of any one **Airport**'s data.
_Avoid_: Aircraft model, plane type

### Operations

**Movement**:
A single landing or a single take-off of an aircraft at an **Airport**; one visit is two Movements, an arrival and a departure. Once recorded, a Movement is never edited, only followed by later entries.
_Avoid_: Flight, operation, event, turnaround

**MTOW**:
An **Aircraft type**'s maximum take-off weight, one of the measures a **Tariff** can charge on.
_Avoid_: Weight, aircraft size

### Billing

**Tariff**:
An **Airport**'s schedule of charges, each charged on passengers, cargo weight, **MTOW**, time or a flat amount, and priced in the **Airport**'s base currency.
_Avoid_: Price list, rate card, fees

**Tariff version**:
One dated edition of a **Tariff**. A **Movement** is always priced by the Tariff version in force at the time the **Movement** happened, not when it is invoiced.
_Avoid_: Current tariff, latest rates

**Landing charge**:
The charge for an arrival **Movement**, scaled by the aircraft's **MTOW**. It goes on the arrival **Movement**'s **Invoice**.
_Avoid_: Landing fee

**Parking charge**:
The charge for the time an aircraft stays between its arrival **Movement** and its matching departure **Movement**. It goes on the departure **Movement**'s **Invoice**, the first point at which the stay's length is known.
_Avoid_: Parking fee, stand fee

**Invoice**:
A request for payment sent to an **Operator** for the charges on one **Movement**, in the **Operator**'s **Billing currency**. It starts as a draft that Finance can change and becomes final when issued; an issued Invoice never changes.
_Avoid_: Bill, statement

**Credit Note**:
A document that reverses all or part of an issued **Invoice**; corrections are always a Credit Note followed, if needed, by a new **Invoice**.
_Avoid_: Refund, correction, adjustment

**Billing currency**:
The currency an **Operator** is invoiced in. It defaults to BDT for domestic **Operators** and USD for international ones. Either type can use BDT or USD when explicitly configured.
_Avoid_: Invoice currency, payment currency

**Exchange rate**:
A dated USD-to-BDT rate that Finance enters. An **Invoice** in USD keeps the Exchange rate in force on the day it was issued.
_Avoid_: FX rate, conversion rate, current rate
