<?php
/**
 * Tests-only: a public post type that stands in for the members-only types
 * sibling plugins register as public and hide with their own checks.
 */

add_action( 'init', function () {
    register_post_type(
        'soli_test_members',
        array(
            'label'        => 'Members only',
            'public'       => true,
            'show_in_rest' => true,
            'rest_base'    => 'soli-test-members',
            'supports'     => array( 'title', 'editor' ),
        )
    );
} );
