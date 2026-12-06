/**
 * The `text_bold` widget: Decap's plain text box with a B button above it (Ivan, 2026-12-06:
 * "Can we do something easy for bolding? Double star is too technical").
 *
 * Select words, press B (or Ctrl+B / Cmd+B), and they get double stars round them; B on bold
 * words takes them off (CpHelpers.toggleBold). The website prints the starred words bold and
 * never shows the stars (src/lib/bold.ts). A line under the box shows how the bold will look, so
 * Ivan never has to read the stars. Line breaks and emojis are kept exactly as typed, which is why
 * this is not Decap's markdown widget.
 */
(function () {
  var h = window.h;
  var createClass = window.createClass;

  function boldEls(text) {
    return CpHelpers.boldParts(text).map(function (p, i) {
      return p.bold ? h('b', { key: i }, p.text) : p.text;
    });
  }

  var Control = createClass({
    componentDidMount: function () {
      this.fit();
    },

    componentDidUpdate: function (prevProps) {
      this.fit();
      // Only right after B changed the text, so a later update can't move the cursor.
      if (this.nextSelection && this.box && prevProps.value !== this.props.value) {
        var sel = this.nextSelection;
        this.nextSelection = null;
        this.box.focus();
        this.box.setSelectionRange(sel.start, sel.end);
      }
    },

    /** Grow with the text, like Decap's own text box. */
    fit: function () {
      var box = this.box;
      if (!box) return;
      box.style.height = 'auto';
      box.style.height = Math.max(box.scrollHeight + 2, 90) + 'px';
    },

    bold: function () {
      var box = this.box;
      if (!box) return;
      var result = CpHelpers.toggleBold(this.props.value || '', box.selectionStart, box.selectionEnd);
      if (!result) {
        box.focus();
        return;
      }
      this.nextSelection = { start: result.start, end: result.end };
      this.props.onChange(result.value);
    },

    onKeyDown: function (e) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault();
        this.bold();
      }
    },

    render: function () {
      var self = this;
      var value = this.props.value || '';
      var hasBold = CpHelpers.boldParts(value).some(function (p) { return p.bold; });
      return h('div', {},
        h('div', { className: 'cp-bold-bar' },
          h('button', {
            type: 'button',
            className: 'cp-bold-btn',
            title: 'Bold: select words, then press B',
            // Keep the selection in the text box when the button is clicked.
            onMouseDown: function (e) { e.preventDefault(); },
            onClick: function () { self.bold(); },
          }, 'B'),
          h('span', { className: 'cp-bold-tip' }, 'Select words, then press B to make them bold.')),
        h('textarea', {
          id: this.props.forID,
          className: this.props.classNameWrapper,
          value: value,
          ref: function (el) { self.box = el; },
          onChange: function (e) { self.nextSelection = null; self.props.onChange(e.target.value); },
          onKeyDown: this.onKeyDown,
          onFocus: this.props.setActiveStyle,
          onBlur: this.props.setInactiveStyle,
          style: { resize: 'vertical', overflow: 'hidden' },
        }),
        hasBold ? h('div', { className: 'cp-bold-look' },
          h('span', { className: 'cp-bold-label' }, 'On the website: '),
          h('span', { style: { whiteSpace: 'pre-line' } }, boldEls(value))) : null);
    },
  });

  var Preview = createClass({
    render: function () {
      return h('div', { style: { whiteSpace: 'pre-line' } }, boldEls(this.props.value || ''));
    },
  });

  window.CpBoldEls = boldEls;
  window.CMS.registerWidget('text_bold', Control, Preview);
})();
