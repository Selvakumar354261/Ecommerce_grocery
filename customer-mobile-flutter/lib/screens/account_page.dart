import 'package:flutter/material.dart';

import '../data/api.dart';
import '../widgets/parts.dart';
import '../widgets/product_card.dart';
import 'branches_sheet.dart';
import 'place_sheet.dart';

class CustomerProfile extends StatefulWidget {
  const CustomerProfile({
    super.key,
    required this.user,
    required this.api,
    required this.onSignedOut,
    this.branches = const [],
  });
  final Map user;
  final Api api;
  final VoidCallback onSignedOut;
  final List branches;
  @override
  State<CustomerProfile> createState() => _CustomerProfileState();
}

class _CustomerProfileState extends State<CustomerProfile> {
  List places = [];
  String error = '';
  bool loading = true, busy = false;
  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    try {
      final data = await widget.api.call('/customer/addresses');
      if (mounted) {
        setState(() {
          places = data;
          error = '';
        });
      }
    } catch (e) {
      if (mounted) setState(() => error = '$e');
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  Future<void> edit([Map? place]) async {
    final saved = await savePlace(
      context,
      widget.api,
      place: place,
      phone: '${widget.user['phone'] ?? ''}',
    );
    if (saved != null && mounted) {
      say(context, '${saved['label']} saved');
      await load();
    }
  }

  Future<void> remove(Map place) async {
    if (!await sure(
      context,
      title: 'Remove ${place['label']}?',
      text: 'Your past orders stay as they are.',
      yes: 'Remove',
      no: 'Keep it',
    )) {
      return;
    }
    try {
      await widget.api.call(
        '/customer/addresses/${place['id']}',
        method: 'DELETE',
      );
    } catch (e) {
      if (mounted) say(context, '$e');
    }
    if (mounted) await load();
  }

  Future<void> signOut() async {
    if (!await sure(
      context,
      title: 'Sign out?',
      text: 'Your basket stays saved in your account for next time.',
      yes: 'Sign out',
      no: 'Stay',
    )) {
      return;
    }
    setState(() => busy = true);
    try {
      await widget.api.logout();
      if (mounted) widget.onSignedOut();
    } catch (e) {
      if (mounted) say(context, '$e');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Widget header() => Container(
    margin: const EdgeInsets.only(bottom: 20),
    padding: const EdgeInsets.all(24),
    decoration: BoxDecoration(
      color: forest,
      borderRadius: BorderRadius.circular(22),
    ),
    child: Column(
      children: [
        const CircleAvatar(
          radius: 32,
          backgroundColor: mint,
          child: Icon(Icons.person_outline, size: 34, color: leaf),
        ),
        const SizedBox(height: 16),
        Text(
          '${widget.user['name'] ?? ''}'.trim().isEmpty
              ? 'Hello'
              : '${widget.user['name']}',
          textAlign: TextAlign.center,
          style: const TextStyle(
            fontSize: 22,
            fontWeight: FontWeight.w700,
            color: Colors.white,
          ),
        ),
        const SizedBox(height: 8),
        const Text(
          'Your CHINNU account',
          textAlign: TextAlign.center,
          style: TextStyle(color: Color(0xffd6f0de)),
        ),
      ],
    ),
  );

  Widget detail(IconData icon, String label, Object? value) => ListTile(
    leading: Icon(icon, color: leaf),
    title: Text(label, style: const TextStyle(fontSize: 12.5, color: softInk)),
    subtitle: Text(
      '${value ?? ''}'.isEmpty ? 'Not added' : '$value',
      style: const TextStyle(
        fontSize: 15,
        fontWeight: FontWeight.w600,
        color: ink,
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final sections = <Widget>[
      header(),
      Card(
        margin: const EdgeInsets.only(bottom: 14),
        child: Column(
          children: [
            detail(Icons.phone_outlined, 'Mobile', widget.user['phone']),
            detail(Icons.mail_outline, 'Email', widget.user['email']),
          ],
        ),
      ),
      Heading('Saved places', action: 'Add', onAction: busy ? null : edit),
      if (error.isNotEmpty)
        Notice(
          error,
          tone: Tone.bad,
          title: 'Your places did not load',
          action: 'Try again',
          onAction: load,
        ),
      if (loading) const LoadingCards(label: 'Loading your places', count: 1),
      if (!loading && error.isEmpty && places.isEmpty)
        Panel(
          onTap: edit,
          child: const Row(
            children: [
              Icon(Icons.add_location_alt_outlined, color: leaf, size: 28),
              SizedBox(width: 14),
              Expanded(
                child: Text(
                  'Save your home, shop or farm once, and choose it with one tap next time.',
                  style: TextStyle(height: 1.4, color: softInk),
                ),
              ),
            ],
          ),
        ),
      for (final p in places)
        Panel(
          onTap: () => edit(p),
          padding: const EdgeInsets.fromLTRB(16, 10, 4, 10),
          child: Row(
            children: [
              Icon(placeIcon('${p['label']}'), color: leaf),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${p['label']}',
                      style: const TextStyle(
                        fontWeight: FontWeight.w800,
                        color: ink,
                      ),
                    ),
                    Text(
                      placeText(p),
                      style: const TextStyle(
                        fontSize: 13,
                        height: 1.4,
                        color: softInk,
                      ),
                    ),
                  ],
                ),
              ),
              IconButton(
                tooltip: 'Remove ${p['label']}',
                onPressed: () => remove(p),
                icon: const Icon(Icons.delete_outline, color: softInk),
              ),
            ],
          ),
        ),
      if (widget.branches.isNotEmpty)
        Card(
          margin: const EdgeInsets.only(top: 6, bottom: 20),
          clipBehavior: Clip.antiAlias,
          child: ListTile(
            leading: const Icon(Icons.storefront_outlined, color: leaf),
            title: const Text(
              'Our shops',
              style: TextStyle(fontWeight: FontWeight.w700),
            ),
            subtitle: const Text('Addresses and opening hours'),
            trailing: const Icon(Icons.chevron_right_rounded),
            onTap: () => showBranches(context, widget.branches),
          ),
        ),
      OutlinedButton.icon(
        style: OutlinedButton.styleFrom(
          foregroundColor: danger,
          backgroundColor: Colors.white,
          side: const BorderSide(color: Color(0xffecc7c3)),
          minimumSize: const Size(0, 50),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
        onPressed: busy ? null : signOut,
        icon: const Icon(Icons.logout, size: 20),
        label: Text(busy ? 'Please wait…' : 'Sign out'),
      ),
    ];
    return RefreshIndicator(
      onRefresh: load,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            for (final (i, s) in sections.indexed)
              Rise(key: ValueKey(i), order: i, child: s),
          ],
        ),
      ),
    );
  }
}
