const REPO = 'https://github.com/matthyne/kg2bin/blob/master/';

export function HelpPanel() {
  return (
    <div class="panel help">
      <section class="card wide prose">
        <h2>About</h2>
        <p>WebCPSkg builds the channel EPROM image for <b>Kyodo KG107</b> (VHF) and <b>Sawtron 999</b> (UHF) radios, and reads
          one back. It runs in your browser. Nothing is uploaded and nothing leaves this page; there is no server. Your work
          is saved in this browser automatically. Its images are byte for byte the same as the <code>kg2bin</code> command-line
          tool makes (see the <a href={REPO + 'README.md'}>README</a>).</p>

        <h3>Workflow</h3>
        <ol>
          <li><b>Radio</b>: pick the radio, name the job, and optionally load an example.</li>
          <li><b>Channels</b>: enter zone, channel, Rx and Tx. Use <i>Fill</i> for a run of channels, <i>Paste</i> or a
            spreadsheet paste for lists, and <i>Open</i> / drop a file to import. A spreadsheet paste into a cell starts at
            that cell's column (a column of Rx values pasted into Rx fills Rx); the Paste dialog starts at Zone. With a zone
            filter on, Paste and Fill only change the rows shown. <i>Example</i> puts one of the example channel lists into a
            zone of your choice (e.g. VHF Marine into zone 2): only examples for this radio can be picked; for an example with
            2 zones you choose which of them to take, and they go into the zones from the one you pick. Whole zones only, and
            the zones it goes into are cleared first (you're warned if they have channels).</li>
          <li><b>Build</b>: check the radio it shows, and when it says READY pick the EPROM part and download the{' '}
            <code>.bin</code>. The file name says which radio it is for: <code>&lt;job&gt;-kg107.bin</code> or{' '}
            <code>&lt;job&gt;-saw999.bin</code> (and <code>&lt;job&gt;-kg107.cbn</code> for tones).</li>
          <li><b>Read</b>: open an image (a <code>.bin</code> dumped from a radio) to see its channels, then download a CSV
            or load it into the editor.</li>
        </ol>

        <h3>Radios</h3>
        <ul>
          <li><b>Kyodo KG107</b>: VHF. Synthesiser reference 1.5 MHz. Can have CTCSS tones (see below).</li>
          <li><b>Sawtron 999</b>: UHF. Reference 6 MHz. No tones. Kyodo's UNIPROG3 calls this type "KG109", so a KG109 is
            the same as a Sawtron 999 here.</li>
        </ul>
        <p>Rx and Tx are set separately (this is not a repeater shift). The receive synthesiser runs 21.6 MHz below the Rx
          frequency (the radio's first IF), so the Rx channel grid is offset by 21.6 MHz from the Tx grid.</p>

        <h3>Zones</h3>
        <ul>
          <li>The radio has <b>2 zones</b> as standard, 99 channels each. Zones are numbered from <b>1</b> on screen.
            Zone 1 is bank 0 in the project file and in the kg2bin CSV <code>bank</code> column.</li>
          <li><b>4 zones</b> need a radio modification. Tick the option on the Radio tab only if your radio has it. Importing
            or loading channels that need zones 3-4 turns it on and tells you.</li>
          <li>Unused slots are written as <code>0xFF</code>.</li>
        </ul>

        <h3>Frequencies and spacing</h3>
        <ul>
          <li>The <b>Offset MHz</b> column on the Channels and Read tabs shows the repeater offset (Tx minus Rx, e.g. −0.6 or
            +1.6), blank on simplex and receive-only channels. It is for reference only: change the offset by editing Tx.</li>
          <li>A frequency has to sit exactly on the synthesiser's channel grid. Allowed steps are 5, 10, 12.5, 25 and 30 kHz.
            One spacing per channel, used for both Rx and Tx.</li>
          <li><b>Auto</b> (blank spacing) picks a step that puts both Rx and Tx on the grid. It prefers 25, then 12.5, 10, 5 and
            finally 30 kHz. The step it chose is shown in grey.</li>
          <li>A frequency that fits no step is an error. It is never changed silently. The <b>Round</b> button on that row
            moves it to the nearest grid frequency, when you ask for it. With Auto spacing, an Rx that is already on a grid
            stays put and Tx is rounded to that step.</li>
          <li><b>Tx blank = receive only.</b> (WebFPP calls that "X"; its blank Tx means simplex, which importers turn into
            Tx = Rx.)</li>
          <li>The name column is kept in the project and the CSV. It is not stored in the EPROM.</li>
        </ul>

        <h3 id="help-ctcss">CTCSS tones</h3>
        <ul>
          <li>Tones are <b>Tx only</b>, <b>KG107 only</b> and <b>zone 1 only</b>. A tone in another zone is an error
            ("tones are supported in zone 1 only"); importers drop it with that reason.</li>
          <li>On the Sawtron 999 the tone column is hidden and a row with a tone is an error. Use <b>Clear tone</b> on the
            row, or <b>Clear all tones</b> on the Radio tab.</li>
          <li>They are not in the channel EPROM. They go in a separate 611-byte <code>.CBN</code> file for the CTCSS option
            board (07-QCT). The Build tab offers it when a channel has a tone.</li>
          <li>The format matches Kyodo's UNIPROG3 byte for byte (checked on its own output; see{' '}
            <a href={REPO + 'docs/CTCSS-FORMAT.md'}>CTCSS-FORMAT.md</a>).</li>
          <li>The chip that holds the tones, and how it is programmed, are not known.</li>
          <li><b>Experimental</b>: not tested on a radio yet.</li>
        </ul>

        <h3>EPROM parts</h3>
        <ul>
          <li>Choose the part your radio takes: <b>2716</b> (2 KB, zone 1 only; what the stock VHF KG107 appears to use),{' '}
            <b>2732</b> (4 KB, zones 1-2), <b>2764</b> (8 KB, all four zones; the default), or a 27128, 27256 or 27512.</li>
          <li>Each zone is 2 KB. If the job uses fewer zones than the chip holds, the zones it uses are repeated to fill the
            chip (zone 1 in every 2 KB block, or zones 1-2 in every 4 KB block). The radio then finds the channels whatever
            the chip's extra address lines are set to, for example a 2764 in a radio built for a 2716.</li>
          <li>A chip too small for the job (a 2716 with channels in zone 2) is refused on the Build tab.</li>
          <li>With <b>4 zones</b> ticked the chip must be 8 KB or larger: the modification selects zones 3-4 with an address
            line a 2716 / 2732 doesn't have, so those two are greyed out and a 2764 is used. The whole 8 KB is written: zones
            with no channels stay blank, never copies of zones 1-2 (a bigger chip repeats the full 8 KB).</li>
          <li>2716 and 2732 are 24-pin parts; the others are 28-pin. Older 2716/2732 chips need a 21-25 V programming
            voltage that some programmers can't supply.</li>
          <li>The Build tab shows a <code>minipro</code> part name. How you program the chip is up to you.</li>
        </ul>

        <h3>Channel cheat sheet (PDF)</h3>
        <ul>
          <li>The PDF button in the top bar makes a one-page sheet: full A4, or Mini (A5) to stick on the radio.</li>
          <li>It lists every good channel in zone order: channel, Rx, Tx (or the shift), Tx tone and name, with callsigns in
            bold. When the job uses more than one zone, channel numbers are coloured by zone, with a key.</li>
          <li>Options: landscape when it gives bigger text, and the Tx shift instead of the Tx frequency. Rows with errors are
            left out and counted at the bottom.</li>
        </ul>

        <h3>Opening and importing files</h3>
        <ul>
          <li><b>.json</b>: a WebCPSkg project, or a WebFPP project (goes to the Import dialog).</li>
          <li><b>.csv</b> / <b>.txt</b>: a kg2bin CSV (<code>bank, channel, rx_freq, tx_freq, ...</code>) opens directly. Any other
            table (CHIRP, RepeaterBook, RadioReference, a spreadsheet) goes to the Import dialog, where you map the columns.
            A kg2bin CSV chosen, dropped or pasted in the Import dialog is taken exactly as in the file (spacing included).</li>
          <li>In an import, a <b>Zone</b> (or Group) column counts from 1, like the grid; a <b>bank</b> column counts from 0,
            like the kg2bin CSV.</li>
          <li><b>.CHL</b>: FM900 channel files go to the Import dialog. A <code>.JOB</code> beside it is ignored.</li>
          <li><b>.bin</b>: opens the Read tab.</li>
          <li>From WebFPP and FM900 files only the channels are kept: number, Rx, Tx, CTCSS tone (if it is a KG107 tone) and name.
            Scan lists, power, keys and firmware settings are dropped.</li>
          <li>The Import dialog lists every row and says why a row was skipped (off the grid, not FM, needs 4 zones...).
            You can untick rows, then Replace or Append. Import is one Undo step.</li>
        </ul>

        <h3>Reading an image</h3>
        <ul>
          <li>Accepts 2, 4, 8, 16, 32 or 64 KB. Repeated copies are read once (zone 1 in every 2 KB, zones 1-2 in every 4 KB,
            or the 8 KB image repeated); if a larger chip's 8 KB copies differ, the first is used and it says so.</li>
          <li>The radio type is detected from the image. Choose it yourself if it can't tell.</li>
          <li>A slot whose Rx and Tx dividers differ, or that is otherwise damaged, is flagged and not loaded.</li>
          <li>A ROM holds no names or tones, so a loaded image has none.</li>
          <li>Key (Kyodo) KM150 (2 m) and KM450 (70 cm) images are recognised and can be read, not built. Every byte starts with F
            (only the low 4 bits are data), the Tx half comes first, the reference is 750 kHz (12 MHz / 16), and the second bank
            of 40 (the reverse-repeater bank, switched by pin 19 of the 2732) starts at slot 65. It is shown as channels 41-80,
            named "Bank 2 ch N". The text labels in the image are shown. Load into editor puts the channels in a KG107 (KM150)
            or Sawtron 999 (KM450) project with spacing on Auto. Format from G6IGA's Key Radio KM Series page
            (superiorsignals.co.uk/keyradio.htm).</li>
        </ul>

        <h3>Saving</h3>
        <ul>
          <li><b>Save</b> writes a project <code>.json</code> you can open anywhere. <b>Export CSV</b> writes the kg2bin CSV
            (the same file the command-line tool reads); it is greyed out while any row has an error.</li>
          <li>Undo and Redo cover the last 100 edits.</li>
        </ul>
      </section>
    </div>
  );
}
