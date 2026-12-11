import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Checkbox, DateTimeField, MoneyField, NumberField, RadioGroup, SelectField, TextField } from "./fields";

describe("TextField", () => {
  it("is named by its visible label and describes itself with its hint", () => {
    render(<TextField label="Flight number" hint="As filed, such as BG 147." name="flightNumber" />);
    const input = screen.getByRole("textbox", { name: "Flight number" });
    expect(input).toHaveAccessibleDescription("As filed, such as BG 147.");
    expect(input).not.toHaveAttribute("aria-invalid");
  });

  it("replaces the hint with the error and marks the field invalid", () => {
    render(<TextField label="Flight number" hint="As filed." error="Enter a flight number." />);
    const input = screen.getByRole("textbox", { name: "Flight number" });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Enter a flight number.");
    expect(screen.queryByText("As filed.")).not.toBeInTheDocument();
  });

  it("says a field is required in words, not colour alone", () => {
    render(<TextField label="Billing contact" required />);
    expect(screen.getByRole("textbox", { name: /Billing contact/ })).toBeRequired();
    expect(screen.getByText("Required")).toBeInTheDocument();
  });

  it("cannot be focused when disabled", async () => {
    render(<TextField label="ICAO code" disabled />);
    await userEvent.tab();
    expect(screen.getByRole("textbox", { name: "ICAO code" })).not.toHaveFocus();
  });
});

describe("NumberField", () => {
  it("shows its unit beside the value and in its name", () => {
    render(<NumberField label="Cargo" unit="kg" defaultValue={1200} />);
    expect(screen.getByRole("spinbutton", { name: "Cargo (kg)" })).toHaveValue(1200);
  });
});

describe("MoneyField", () => {
  it("reports typed amounts in minor units and submits them that way", async () => {
    const onValueChange = vi.fn();
    const { container } = render(
      <form><MoneyField label="Amount" currency="BDT" name="amountMinor" onValueChange={onValueChange} /></form>,
    );
    await userEvent.type(screen.getByRole("textbox", { name: "Amount (BDT)" }), "1,250.5");
    expect(onValueChange).toHaveBeenLastCalledWith(125050);
    const form = container.querySelector("form")!;
    expect(new FormData(form).get("amountMinor")).toBe("125050");
  });

  it("shows what is wrong once the field is left, then clears when fixed", async () => {
    render(<MoneyField label="Amount" currency="USD" />);
    const input = screen.getByRole("textbox", { name: "Amount (USD)" });
    await userEvent.type(input, "12.345");
    expect(input).not.toHaveAttribute("aria-invalid");
    await userEvent.tab();
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Use at most 2 decimal places.");
    await userEvent.clear(input);
    await userEvent.type(input, "12.34");
    expect(input).not.toHaveAttribute("aria-invalid");
  });

  it("starts from an amount in minor units", () => {
    render(<MoneyField label="Rate" currency="BDT" defaultValue={45000} />);
    expect(screen.getByRole("textbox", { name: "Rate (BDT)" })).toHaveValue("450.00");
  });
});

describe("DateTimeField", () => {
  it("shows a UTC instant as the Airport's wall time and names the zone", () => {
    render(<DateTimeField label="Landing time" timeZone="Asia/Dhaka" value="2026-12-10T03:30:00.000Z" onChange={() => {}} />);
    const input = screen.getByLabelText("Landing time");
    expect(input).toHaveValue("2026-12-10T09:30");
    expect(input).toHaveAccessibleDescription("Reads as 10 Dec 2026, 09:30, Asia/Dhaka time (UTC+06:00).");
  });

  it("names only the zone while empty, since the browser sets the order of day and month", () => {
    render(<DateTimeField label="Landing time" timeZone="Asia/Dhaka" value={null} onChange={() => {}} />);
    expect(screen.getByLabelText("Landing time")).toHaveAccessibleDescription("Asia/Dhaka time (UTC+06:00).");
  });

  it("hands back a UTC instant for the time entered at the Airport", () => {
    const onChange = vi.fn();
    render(<DateTimeField label="Landing time" timeZone="Asia/Dhaka" value={null} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Landing time"), { target: { value: "2026-12-10T10:05" } });
    expect(onChange).toHaveBeenLastCalledWith("2026-12-10T04:05:00.000Z");
  });

  it("keeps a nonexistent wall time visible with a validation error", () => {
    const onChange = vi.fn();
    render(<DateTimeField label="Landing time" timeZone="Europe/London" value={null} onChange={onChange} />);
    const input = screen.getByLabelText("Landing time");
    fireEvent.change(input, { target: { value: "2026-03-29T01:30" } });
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(input).toHaveValue("2026-03-29T01:30");
    expect(input).toBeInvalid();
    expect(input).toHaveAccessibleDescription("This date and time does not exist in the Airport's time zone.");
    fireEvent.change(input, { target: { value: "2026-03-29T02:30" } });
    expect(onChange).toHaveBeenLastCalledWith("2026-03-29T01:30:00.000Z");
    expect(input).toBeValid();
  });
});

describe("SelectField", () => {
  it("offers its options and starts on the placeholder", async () => {
    const onChange = vi.fn();
    render(
      <SelectField
        label="Runway"
        placeholder="Choose runway"
        options={[{ value: "r1", label: "14/32" }, { value: "r2", label: "09/27", disabled: true }]}
        onChange={(event) => onChange(event.target.value)}
      />,
    );
    const select = screen.getByRole("combobox", { name: "Runway" });
    expect(select).toHaveValue("");
    expect(screen.getByRole("option", { name: "09/27" })).toBeDisabled();
    await userEvent.selectOptions(select, "r1");
    expect(onChange).toHaveBeenCalledWith("r1");
  });
});

describe("Checkbox", () => {
  it("toggles with the space bar", async () => {
    render(<Checkbox label="Include retired runways" />);
    await userEvent.tab();
    await userEvent.keyboard(" ");
    expect(screen.getByRole("checkbox", { name: "Include retired runways" })).toBeChecked();
  });

  it("cannot be toggled when disabled", async () => {
    render(<Checkbox label="Priority" disabled />);
    await userEvent.click(screen.getByRole("checkbox", { name: "Priority" }));
    expect(screen.getByRole("checkbox", { name: "Priority" })).not.toBeChecked();
  });
});

describe("RadioGroup", () => {
  const options = [
    { value: "passenger", label: "Passenger" },
    { value: "cargo", label: "Cargo" },
  ];

  it("is a named group that moves the choice with arrow keys", async () => {
    const onChange = vi.fn();
    render(<RadioGroup legend="Traffic" name="traffic" options={options} value="passenger" onChange={onChange} />);
    expect(screen.getByRole("radiogroup", { name: "Traffic" })).toBeInTheDocument();
    await userEvent.tab();
    expect(screen.getByRole("radio", { name: "Passenger" })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    expect(onChange).toHaveBeenCalledWith("cargo");
  });

  it("describes the whole group with its error", () => {
    render(<RadioGroup legend="Route" name="route" options={options} value={null} onChange={() => {}} error="Choose a route." />);
    expect(screen.getByRole("radiogroup", { name: "Route" })).toHaveAccessibleDescription("Choose a route.");
    expect(screen.getByRole("radiogroup", { name: "Route" })).toHaveAttribute("aria-invalid", "true");
  });
});
