import { useState } from "react";
import { Pencil, Plus, Share2, Trash2 } from "lucide-react";
import { BANKS } from "../lib/banks";
import { type BankData, type CardData, type Item, logAction, type Nominee } from "../lib/items";
import { ShareModal } from "../Share";
import { Area, Button, Confirm, Empty, Field, Form, Head, IconButton, Line, Mark, Modal, Pick, SecretField, Tabs, useJob } from "../ui";
import { useItems, useVault } from "../VaultContext";

const groups = (n: string) => (/^3[47]/.test(n) ? n.replace(/^(.{4})(.{0,6})(.*)$/, "$1 $2 $3").trim() : n.replace(/(.{4})(?=.)/g, "$1 "));

/** The check digit every card number carries. Catches typing slips. */
export function validCard(n: string) {
  if (!/^\d{12,19}$/.test(n)) return false;
  const sum = [...n].reverse().reduce((s, c, i) => s + (i % 2 ? [0, 2, 4, 6, 8, 1, 3, 5, 7, 9][+c] : +c), 0);
  return sum % 10 === 0;
}
/** RuPay shares some ranges with other networks, so its own 60, 65, 81, 82 and 508 come first. */
export const network = (n: string) =>
  /^(60|65|81|82|508)/.test(n) ? "RuPay" : /^4/.test(n) ? "Visa" : /^(5[1-5]|2[2-7])/.test(n) ? "Mastercard" : /^3[47]/.test(n) ? "Amex" : /^3[068]/.test(n) ? "Diners" : "";

export function CardForm({ item, onClose }: { item?: Item<"card">; onClose: () => void }) {
  const vault = useVault();
  const job = useJob();
  const [d, setD] = useState<CardData>(item?.data ?? { bank: "", holder: "", number: "", expiry: "", cvv: "", notes: "" });
  const save = async () => {
    const ok = await job.run(async () => {
      if (!validCard(d.number)) throw new Error("That card number is not valid. Check the digits.");
      const m = /^(\d\d)\/(\d\d)$/.exec(d.expiry);
      if (!m || +m[1] < 1 || +m[1] > 12) throw new Error("Type the expiry as MM/YY, such as 08/29.");
      await (item ? vault.update(item, d) : vault.add("card", d));
    }, "Saved.");
    if (ok) onClose();
  };
  return (
    <Modal title={item ? "Edit card" : "Add a card"} onClose={onClose} guard>
      <Form submit="Save" busy={job.busy} error={job.error} onCancel={onClose} onSubmit={() => void save()}>
        <Field label="Bank or card name" required autoFocus list="kl-banks" placeholder="HDFC Bank" value={d.bank} onChange={(e) => setD({ ...d, bank: e.target.value })} />
        <Field label="Card number" required inputMode="numeric" className="[&_input]:mono" value={groups(d.number)} onChange={(e) => setD({ ...d, number: e.target.value.replace(/\D/g, "").slice(0, 19) })} hint={network(d.number) || undefined} />
        <Field label="Name on card" value={d.holder} onChange={(e) => setD({ ...d, holder: e.target.value })} />
        <div className="grid grid-cols-2 gap-4">
          <Field
            label="Expiry" required inputMode="numeric" placeholder="MM/YY" value={d.expiry}
            onChange={(e) => {
              const n = e.target.value.replace(/\D/g, "").slice(0, 4);
              setD({ ...d, expiry: n.length > 2 ? `${n.slice(0, 2)}/${n.slice(2)}` : n });
            }}
          />
          <SecretField label="CVV" inputMode="numeric" value={d.cvv} onChange={(e) => setD({ ...d, cvv: e.target.value.replace(/\D/g, "").slice(0, 4) })} />
        </div>
        <Area label="Notes" value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} />
        <Banks />
      </Form>
    </Modal>
  );
}

const Banks = () => <datalist id="kl-banks">{BANKS.map((b) => <option key={b} value={b} />)}</datalist>;

type NomineeData = { nominee?: Nominee; nomineeName?: string };
export function NomineeFields({ nominee = "", nomineeName = "", onChange }: NomineeData & { onChange: (n: NomineeData) => void }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Pick label="Nominee" options={[["", "Not checked yet"], ["yes", "Has a nominee"], ["no", "No nominee"]]} value={nominee} onChange={(e) => onChange({ nominee: e.target.value as Nominee, nomineeName })} />
      {nominee === "yes" && <Field label="Nominee's name" value={nomineeName} onChange={(e) => onChange({ nominee, nomineeName: e.target.value })} />}
    </div>
  );
}

export function BankForm({ item, onClose }: { item?: Item<"bank">; onClose: () => void }) {
  const vault = useVault();
  const job = useJob();
  const [d, setD] = useState<BankData>(item?.data ?? { bank: "", holder: "", number: "", ifsc: "", accountType: "Savings", notes: "" });
  const set = (k: keyof BankData) => (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value });
  const save = async () => {
    const ok = await job.run(async () => {
      if (d.ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(d.ifsc)) throw new Error("An IFSC code has 11 characters, such as HDFC0001234.");
      const bank = { ...d, nominee: d.nominee ?? "", nomineeName: d.nominee === "yes" ? d.nomineeName : "" };
      await (item ? vault.update(item, bank) : vault.add("bank", bank));
    }, "Saved.");
    if (ok) onClose();
  };
  return (
    <Modal title={item ? "Edit bank account" : "Add a bank account"} onClose={onClose} guard>
      <Form submit="Save" busy={job.busy} error={job.error} onCancel={onClose} onSubmit={() => void save()}>
        <Field label="Bank" required autoFocus list="kl-banks" placeholder="State Bank of India" value={d.bank} onChange={set("bank")} />
        <Field label="Account holder" value={d.holder} onChange={set("holder")} />
        <Field label="Account number" required inputMode="numeric" className="[&_input]:mono" value={d.number} onChange={(e) => setD({ ...d, number: e.target.value.replace(/[^\dA-Za-z]/g, "") })} />
        <div className="grid grid-cols-2 gap-4">
          <Field label="IFSC" className="[&_input]:mono" value={d.ifsc} onChange={(e) => setD({ ...d, ifsc: e.target.value.toUpperCase().trim() })} />
          <Pick label="Type" options={["Savings", "Current", "Salary", "NRE", "NRO", "Other"]} value={d.accountType} onChange={set("accountType")} />
        </div>
        <NomineeFields nominee={d.nominee} nomineeName={d.nomineeName} onChange={(n) => setD({ ...d, ...n })} />
        <Area label="Notes" value={d.notes} onChange={set("notes")} />
        <Banks />
      </Form>
    </Modal>
  );
}

type One = Item<"card"> | Item<"bank">;
type Doing = { act: "edit" | "share" | "delete"; item: One } | { act: "card" | "bank" } | null;

export default function Banking() {
  const vault = useVault();
  const cards = useItems("card");
  const banks = useItems("bank");
  const [tab, setTab] = useState<"cards" | "accounts">("cards");
  const [doing, setDoing] = useState<Doing>(null);
  const close = () => setDoing(null);
  const log = (action: "reveal" | "copy", item: One) => () => void logAction(vault.userId, action, item.kind, item.id);
  const add = tab === "cards"
    ? <Button onClick={() => setDoing({ act: "card" })}><Plus className="h-4 w-4" /> Add card</Button>
    : <Button onClick={() => setDoing({ act: "bank" })}><Plus className="h-4 w-4" /> Add account</Button>;
  const name = (i: One) => `${i.data.bank} ${i.data.number.slice(-4)}`;
  const buttons = (item: One) => (
    <div className="-mr-2 flex">
      <IconButton label={`Share ${name(item)}`} onClick={() => setDoing({ act: "share", item })}><Share2 className="h-4 w-4" /></IconButton>
      <IconButton label={`Edit ${name(item)}`} onClick={() => setDoing({ act: "edit", item })}><Pencil className="h-4 w-4" /></IconButton>
      <IconButton label={`Delete ${name(item)}`} onClick={() => setDoing({ act: "delete", item })}><Trash2 className="h-4 w-4" /></IconButton>
    </div>
  );

  return (
    <>
      <Head title="Cards and banks" action={add}>Card and account details, encrypted on this device before they are saved.</Head>
      <Tabs label="Kind" value={tab} onChange={setTab} options={[["cards", "Cards", cards.length], ["accounts", "Bank accounts", banks.length]]} />

      {tab === "cards" ? (
        !cards.length ? (
          <Empty title="No cards yet" action={add}>Save a debit or credit card to have its number, expiry and CVV at hand.</Empty>
        ) : (
          <ul className="grid gap-5 md:grid-cols-2 2xl:grid-cols-3">
            {cards.map((item) => (
              <li key={item.id} className="min-w-0 border">
                <div data-sheet="orange" className="grid-paper flex aspect-[1.9] flex-col justify-between p-5">
                  <div className="flex items-start justify-between gap-3">
                    <span className="truncate font-bold">{item.data.bank}</span>
                    <span className="caps">{network(item.data.number)}</span>
                  </div>
                  <div className="mono text-lg tracking-wider">•••• {item.data.number.slice(-4)}</div>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="truncate">{item.data.holder || "No name saved"}</span>
                    <span className="mono">{item.data.expiry}</span>
                  </div>
                </div>
                <div className="p-4">
                  <div className="flex items-center justify-between">
                    <h2 className="truncate text-sm font-bold">{item.data.bank}</h2>
                    {buttons(item)}
                  </div>
                  <Line label="Card number" secret value={groups(item.data.number)} onReveal={log("reveal", item)} onCopy={log("copy", item)} />
                  <Line label="CVV" secret value={item.data.cvv} onReveal={log("reveal", item)} onCopy={log("copy", item)} />
                  {item.data.notes && <p className="mt-2 whitespace-pre-wrap break-words border-t pt-2 text-sm text-muted-foreground">{item.data.notes}</p>}
                </div>
              </li>
            ))}
          </ul>
        )
      ) : !banks.length ? (
        <Empty title="No bank accounts yet" action={add}>Save the account number and IFSC you need when someone asks where to send money.</Empty>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {banks.map((item) => (
            <li key={item.id} className="min-w-0 border p-4">
              <div className="mb-2 flex items-center gap-3">
                <Mark name={item.data.bank} />
                <div className="min-w-0 flex-1">
                  <h2 className="truncate font-bold">{item.data.bank}</h2>
                  <p className="text-xs text-muted-foreground">{item.data.accountType}</p>
                </div>
                {buttons(item)}
              </div>
              <Line label="Account holder" value={item.data.holder} />
              <Line label="Account number" secret value={item.data.number} onReveal={log("reveal", item)} onCopy={log("copy", item)} />
              <Line label="IFSC" value={item.data.ifsc} />
              <p className="mt-1 text-xs text-muted-foreground">Nominee</p>
              <p className="text-sm">{item.data.nominee === "yes" ? item.data.nomineeName || "Yes" : item.data.nominee === "no" ? "None" : "Not checked"}</p>
              {item.data.notes && <p className="mt-2 whitespace-pre-wrap break-words border-t pt-2 text-sm text-muted-foreground">{item.data.notes}</p>}
            </li>
          ))}
        </ul>
      )}

      {doing?.act === "card" && <CardForm onClose={close} />}
      {doing?.act === "bank" && <BankForm onClose={close} />}
      {doing?.act === "edit" && (doing.item.kind === "card" ? <CardForm item={doing.item} onClose={close} /> : <BankForm item={doing.item} onClose={close} />)}
      {doing?.act === "share" && (
        <ShareModal
          kind={doing.item.kind} itemId={doing.item.id} title={doing.item.data.bank} onClose={close}
          fields={
            doing.item.kind === "card"
              ? [{ label: "Card number", value: groups(doing.item.data.number) }, { label: "Name on card", value: doing.item.data.holder }, { label: "Expiry", value: doing.item.data.expiry }, { label: "CVV", value: doing.item.data.cvv }]
              : [{ label: "Account holder", value: doing.item.data.holder }, { label: "Account number", value: doing.item.data.number }, { label: "IFSC", value: doing.item.data.ifsc }, { label: "Account type", value: doing.item.data.accountType }]
          }
        />
      )}
      {doing?.act === "delete" && (
        <Confirm title={`Delete ${name(doing.item)}?`} action="Delete" onClose={close} onConfirm={() => vault.remove(doing.item.id, doing.item.kind)}>
          This removes it from Kryptes. It does not cancel the card or close the account. This cannot be undone.
        </Confirm>
      )}
    </>
  );
}
