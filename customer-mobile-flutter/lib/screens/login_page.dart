import 'package:flutter/material.dart';

import '../data/api.dart';
import '../data/places.dart';
import '../festive/festive.dart';
import '../festive/scenes.dart';
import '../widgets/parts.dart';
import '../widgets/product_card.dart';
import 'login_look.dart';
import 'place_sheet.dart';

class CustomerLogin extends StatefulWidget {
  const CustomerLogin({super.key, required this.api, this.festive});
  final Api api;
  final FestiveController? festive;
  @override
  State<CustomerLogin> createState() => _CustomerLoginState();
}

class _CustomerLoginState extends State<CustomerLogin> {
  final phone = TextEditingController(),
      otp = TextEditingController(),
      name = TextEditingController(),
      email = TextEditingController();
  bool sent = false, profile = false, busy = false;
  String error = '', dev = '';
  @override
  void dispose() {
    for (final c in [phone, otp, name, email]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> act(Future<void> Function() work) async {
    if (busy) return;
    setState(() {
      busy = true;
      error = '';
    });
    try {
      await work();
    } catch (e) {
      if (mounted) setState(() => error = '$e');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> send() async {
    final r = await widget.api.call(
      '/auth/otp/request',
      method: 'POST',
      body: {'phone': phone.text},
    );
    if (!mounted) return;
    final again = sent;
    setState(() {
      sent = true;
      otp.clear();
      dev = r['development_otp'] ?? '';
    });
    if (again) say(context, 'A new code is on its way');
  }

  Future<void> verify() async {
    final r = await widget.api.call(
      '/auth/otp/verify',
      method: 'POST',
      body: {
        'phone': phone.text,
        'otp': otp.text,
        if (profile) 'name': name.text.trim(),
        if (profile && email.text.trim().isNotEmpty) 'email': email.text.trim(),
      },
    );
    if (!mounted) return;
    if (r['profile_required'] == true) {
      setState(() => profile = true);
    } else {
      Navigator.pop(context, true);
    }
  }

  void submit() {
    if (!ready) return;
    FocusManager.instance.primaryFocus?.unfocus();
    act(sent ? verify : send);
  }

  bool get ready => profile
      ? name.text.trim().length > 1
      : sent
      ? otp.text.length == 6
      : isMobile(phone.text);

  void changeNumber() => setState(() {
    sent = false;
    dev = error = '';
    otp.clear();
  });

  List<Widget> fields() => [
    if (profile) ...[
      TextField(
        controller: name,
        enabled: !busy,
        textCapitalization: TextCapitalization.words,
        autofillHints: const [AutofillHints.name],
        decoration: box('Full name'),
      ),
      const SizedBox(height: 14),
      TextField(
        controller: email,
        enabled: !busy,
        keyboardType: TextInputType.emailAddress,
        autofillHints: const [AutofillHints.email],
        decoration: box('Email (optional)'),
      ),
    ] else if (!sent)
      MobileField(
        phone,
        label: 'Mobile number',
        help: 'Enter your 10-digit mobile number.',
        enabled: !busy,
        onDone: submit,
      )
    else ...[
      Container(
        padding: const EdgeInsets.fromLTRB(16, 4, 6, 4),
        decoration: BoxDecoration(
          color: paper,
          borderRadius: BorderRadius.circular(14),
        ),
        child: Row(
          children: [
            Expanded(
              child: Text(
                '+91 ${phone.text}',
                style: const TextStyle(fontWeight: FontWeight.w700, color: ink),
              ),
            ),
            TextButton(
              onPressed: busy ? null : changeNumber,
              child: const Text(
                'Change',
                semanticsLabel: 'Change mobile number',
              ),
            ),
          ],
        ),
      ),
      const SizedBox(height: 18),
      OtpBoxes(controller: otp, enabled: !busy, onDone: submit),
      if (dev.isNotEmpty)
        Padding(
          padding: const EdgeInsets.only(top: 14),
          child: Notice(
            dev,
            icon: Icons.vpn_key_outlined,
            title: 'Demo code',
            action: 'Use demo code',
            onAction: busy ? null : () => otp.text = dev,
          ),
        ),
      Align(
        child: TextButton(
          onPressed: busy ? null : () => act(send),
          child: const Text('Send a new code'),
        ),
      ),
    ],
  ];

  @override
  Widget build(BuildContext context) {
    final (title, text, button, working) = profile
        ? (
            'Create your account',
            'Your number is verified. Tell us your name once to finish.',
            'Create account',
            'Creating your account',
          )
        : sent
        ? (
            'Enter your code',
            'Type the six-digit code we sent to your mobile.',
            'Verify and continue',
            'Checking the code',
          )
        : (
            'Continue with mobile',
            'We will send you a six-digit code to sign in. No password needed.',
            'Send code',
            'Sending the code',
          );
    final theme = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('My account')),
      body: FestivePage(
        controller: widget.festive,
        place: FestivePlace.browse,
        child: SingleChildScrollView(
          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          child: LoginCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (!profile) ...[
                  LoginSteps(current: sent ? 1 : 0),
                  const SizedBox(height: 22),
                ],
                RiseIn(
                  name: title,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(title, style: theme.headlineMedium),
                      const SizedBox(height: 8),
                      Text(
                        text,
                        style: theme.bodyMedium?.copyWith(color: softInk),
                      ),
                      const SizedBox(height: 20),
                      ...fields(),
                    ],
                  ),
                ),
                if (error.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 14),
                    child: Shake(
                      key: ValueKey(error),
                      child: Notice(error, tone: Tone.bad),
                    ),
                  ),
                const SizedBox(height: 18),
                ListenableBuilder(
                  listenable: Listenable.merge([phone, otp, name]),
                  builder: (context, _) => BusyButton(
                    label: button,
                    busy: busy,
                    busyLabel: working,
                    onPressed: ready ? submit : null,
                  ),
                ),
                const SizedBox(height: 20),
                const Divider(height: 1, color: line),
                const SizedBox(height: 6),
                Wrap(
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(
                      'Just looking?',
                      style: theme.bodyMedium?.copyWith(color: softInk),
                    ),
                    TextButton(
                      onPressed: busy
                          ? null
                          : () => Navigator.maybePop(context),
                      child: const Text('Continue shopping'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
